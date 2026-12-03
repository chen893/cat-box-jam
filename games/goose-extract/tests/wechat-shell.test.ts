import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import type { MapDef, SimEvent, WorldSnapshot } from '@goose-extract/core';
import {
  GooseRenderer,
  PCFShadowMap,
  PCFSoftShadowMap,
  type OffscreenCanvasLike,
} from '@goose-extract/render';
import { COPY_COMPLIANCE, COPY_NOTICES, COPY_SHARE, PROFILE_STORAGE_KEY } from '@goose-extract/session';
import {
  WxRuntimeMonitors,
  computeCapsuleSafeInsets,
  createWxAudioPlatform,
  createWxStorageAdapter,
  ensureWxCanvasEventShim,
  readWxEnvInfo,
  resolveSafeAreaInsets,
  resolveWxGlobalRoot,
  type SafeButtonRect,
  type WxCanvas,
  type WxCanvasLike,
  type WxImageLike,
  type WxInnerAudioContext,
  type WxMemoryWarningResult,
  type WxMenuButtonRect,
  type WxMinigameApi,
  type WxSafeAreaRect,
  type WxTouchEvent,
  type WxUnhandledRejectionResult,
  type WxUpdateManager,
} from '../apps/wechat-game/src/wx-host.ts';
import {
  bootWechatGame,
  createWechatGameRuntime,
  type WechatRendererLike,
} from '../apps/wechat-game/src/game.ts';
import {
  WxHudCanvas,
  computeRectUnionArea,
  getRightStickRestCenter,
} from '../apps/wechat-game/src/wx-hud-canvas.ts';

interface TextDrawRecord {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

interface ArcDrawRecord {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly startAngle: number;
  readonly endAngle: number;
  readonly strokeStyle: string;
  readonly globalAlpha: number;
}

interface StrokeRectRecord {
  readonly strokeStyle: string;
  readonly globalAlpha: number;
}

interface MockWxHarness {
  readonly wxApi: WxMinigameApi;
  readonly storage: Map<string, string>;
  readonly getStorageSpy: ReturnType<typeof vi.fn>;
  readonly setStorageSpy: ReturnType<typeof vi.fn>;
  readonly textDraws: TextDrawRecord[];
  readonly arcDraws: ArcDrawRecord[];
  readonly strokeDraws: StrokeRectRecord[];
  readonly getDrawOpCount: () => number;
  readonly emitTouchStart: (x: number, y: number, id?: number) => void;
  readonly emitTouchMove: (x: number, y: number, id?: number) => void;
  readonly emitTouchEnd: (x: number, y: number, id?: number) => void;
  readonly emitTouchCancel: (x: number, y: number, id?: number) => void;
  readonly emitRawTouchStart: (ev: WxTouchEvent) => void;
  readonly emitRawTouchMove: (ev: WxTouchEvent) => void;
  readonly emitRawTouchEnd: (ev: WxTouchEvent) => void;
  readonly emitRawTouchCancel: (ev: WxTouchEvent) => void;
  readonly emitHide: () => void;
  readonly emitWindowResize: (width: number, height: number) => void;
}

function createMockWxApi(opts?: {
  width?: number;
  height?: number;
  dpr?: number;
  menuRect?: WxMenuButtonRect | null;
  throwOnRead?: boolean;
}): MockWxHarness {
  let width = opts?.width ?? 844;
  let height = opts?.height ?? 390;
  const dpr = opts?.dpr ?? 2;
  const menuRect =
    opts?.menuRect !== undefined
      ? opts.menuRect
      : { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 };

  const storage = new Map<string, string>();
  const textDraws: TextDrawRecord[] = [];
  const arcDraws: ArcDrawRecord[] = [];
  const strokeDraws: StrokeRectRecord[] = [];
  let drawOps = 0;

  const touchStartListeners: ((e: WxTouchEvent) => void)[] = [];
  const touchMoveListeners: ((e: WxTouchEvent) => void)[] = [];
  const touchEndListeners: ((e: WxTouchEvent) => void)[] = [];
  const touchCancelListeners: ((e: WxTouchEvent) => void)[] = [];
  const hideListeners: (() => void)[] = [];
  const showListeners: (() => void)[] = [];
  const resizeListeners: ((e: { windowWidth: number; windowHeight: number }) => void)[] = [];

  function makeMockCanvas(): WxCanvas {
    const stateStack: { globalAlpha: number; strokeStyle: string; fillStyle: string }[] = [];
    const ctx2d = {
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      globalAlpha: 1,
      font: '12px sans-serif',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      imageSmoothingEnabled: false,
      save() {
        stateStack.push({
          globalAlpha: ctx2d.globalAlpha,
          strokeStyle: ctx2d.strokeStyle,
          fillStyle: ctx2d.fillStyle,
        });
      },
      restore() {
        const prev = stateStack.pop();
        if (prev) {
          ctx2d.globalAlpha = prev.globalAlpha;
          ctx2d.strokeStyle = prev.strokeStyle;
          ctx2d.fillStyle = prev.fillStyle;
        }
      },
      setTransform() {},
      translate() {},
      rotate() {},
      scale() {},
      clearRect() {
        drawOps += 1;
      },
      fillRect() {
        drawOps += 1;
      },
      strokeRect() {
        drawOps += 1;
        strokeDraws.push({
          strokeStyle: String(ctx2d.strokeStyle),
          globalAlpha: ctx2d.globalAlpha,
        });
      },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc(x: number, y: number, radius: number, startAngle: number, endAngle: number) {
        arcDraws.push({
          x,
          y,
          radius,
          startAngle,
          endAngle,
          strokeStyle: String(ctx2d.strokeStyle),
          globalAlpha: ctx2d.globalAlpha,
        });
      },
      ellipse() {},
      fill() {
        drawOps += 1;
      },
      stroke() {
        drawOps += 1;
        strokeDraws.push({
          strokeStyle: String(ctx2d.strokeStyle),
          globalAlpha: ctx2d.globalAlpha,
        });
      },
      fillText(text: string, x: number, y: number) {
        drawOps += 1;
        textDraws.push({ text, x, y });
      },
      drawImage() {
        drawOps += 1;
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      createLinearGradient() {
        return { addColorStop() {} };
      },
    };

    const canvas = {
      width: 320,
      height: 240,
      getContext(id: string) {
        if (id === '2d') return ctx2d;
        return null;
      },
    };
    return canvas as unknown as WxCanvas;
  }

  const getStorageSpy = vi.fn((key: string): unknown => {
    if (opts?.throwOnRead) {
      throw new Error('WeChat storage I/O corrupted');
    }
    return storage.has(key) ? storage.get(key) : '';
  });

  const setStorageSpy = vi.fn((key: string, data: string): void => {
    storage.set(key, data);
  });

  const wxApi: WxMinigameApi = {
    createCanvas: () => makeMockCanvas(),
    getSystemInfoSync: () => ({
      windowWidth: width,
      windowHeight: height,
      screenWidth: width,
      screenHeight: height,
      pixelRatio: dpr,
    }),
    getMenuButtonBoundingClientRect: () => menuRect,
    getStorageSync: getStorageSpy,
    setStorageSync: setStorageSpy,
    createWebAudioContext: () => null,
    onTouchStart(cb) {
      touchStartListeners.push(cb);
    },
    onTouchMove(cb) {
      touchMoveListeners.push(cb);
    },
    onTouchEnd(cb) {
      touchEndListeners.push(cb);
    },
    onTouchCancel(cb) {
      touchCancelListeners.push(cb);
    },
    offTouchStart(cb) {
      const idx = touchStartListeners.indexOf(cb);
      if (idx >= 0) touchStartListeners.splice(idx, 1);
    },
    offTouchMove(cb) {
      const idx = touchMoveListeners.indexOf(cb);
      if (idx >= 0) touchMoveListeners.splice(idx, 1);
    },
    offTouchEnd(cb) {
      const idx = touchEndListeners.indexOf(cb);
      if (idx >= 0) touchEndListeners.splice(idx, 1);
    },
    offTouchCancel(cb) {
      const idx = touchCancelListeners.indexOf(cb);
      if (idx >= 0) touchCancelListeners.splice(idx, 1);
    },
    onHide(cb) {
      hideListeners.push(cb);
    },
    onShow(cb) {
      showListeners.push(cb);
    },
    offHide(cb) {
      const idx = hideListeners.indexOf(cb);
      if (idx >= 0) hideListeners.splice(idx, 1);
    },
    offShow(cb) {
      const idx = showListeners.indexOf(cb);
      if (idx >= 0) showListeners.splice(idx, 1);
    },
    onWindowResize(cb) {
      resizeListeners.push(cb);
    },
    offWindowResize(cb) {
      const idx = resizeListeners.indexOf(cb);
      if (idx >= 0) resizeListeners.splice(idx, 1);
    },
  };

  const activeTouches = new Map<number, { identifier: number; clientX: number; clientY: number }>();

  return {
    wxApi,
    storage,
    getStorageSpy,
    setStorageSpy,
    textDraws,
    arcDraws,
    strokeDraws,
    getDrawOpCount: () => drawOps,
    emitTouchStart(x: number, y: number, id = 1) {
      const touch = { identifier: id, clientX: x, clientY: y };
      activeTouches.set(id, touch);
      const ev: WxTouchEvent = {
        touches: Array.from(activeTouches.values()),
        changedTouches: [touch],
      };
      for (const fn of touchStartListeners) fn(ev);
    },
    emitTouchMove(x: number, y: number, id = 1) {
      const touch = { identifier: id, clientX: x, clientY: y };
      activeTouches.set(id, touch);
      const ev: WxTouchEvent = {
        touches: Array.from(activeTouches.values()),
        changedTouches: [touch],
      };
      for (const fn of touchMoveListeners) fn(ev);
    },
    emitTouchEnd(x: number, y: number, id = 1) {
      const touch = { identifier: id, clientX: x, clientY: y };
      activeTouches.delete(id);
      const ev: WxTouchEvent = {
        touches: Array.from(activeTouches.values()),
        changedTouches: [touch],
      };
      for (const fn of touchEndListeners) fn(ev);
    },
    emitTouchCancel(x: number, y: number, id = 1) {
      const touch = { identifier: id, clientX: x, clientY: y };
      activeTouches.delete(id);
      const ev: WxTouchEvent = {
        touches: Array.from(activeTouches.values()),
        changedTouches: [touch],
      };
      for (const fn of touchCancelListeners) fn(ev);
    },
    emitRawTouchStart(ev: WxTouchEvent) {
      for (const fn of touchStartListeners) fn(ev);
    },
    emitRawTouchMove(ev: WxTouchEvent) {
      for (const fn of touchMoveListeners) fn(ev);
    },
    emitRawTouchEnd(ev: WxTouchEvent) {
      for (const fn of touchEndListeners) fn(ev);
    },
    emitRawTouchCancel(ev: WxTouchEvent) {
      for (const fn of touchCancelListeners) fn(ev);
    },
    emitHide() {
      for (const fn of hideListeners) fn();
    },
    emitWindowResize(nextW: number, nextH: number) {
      width = nextW;
      height = nextH;
      for (const fn of resizeListeners) {
        fn({ windowWidth: nextW, windowHeight: nextH });
      }
    },
  };
}

function createSpyRenderer(): WechatRendererLike & {
  rebuildMapSpy: ReturnType<typeof vi.fn>;
  resizeSpy: ReturnType<typeof vi.fn>;
  setHudCanvasSpy: ReturnType<typeof vi.fn>;
  markDirtySpy: ReturnType<typeof vi.fn>;
  renderSpy: ReturnType<typeof vi.fn>;
  setTouchAimGuideSpy: ReturnType<typeof vi.fn>;
  setAimGuideSpy: ReturnType<typeof vi.fn>;
  syncedEvents: SimEvent[];
} {
  const rebuildMapSpy = vi.fn((_map: MapDef) => {});
  const resizeSpy = vi.fn((_w: number, _h: number, _dpr: number) => {});
  const setHudCanvasSpy = vi.fn((_canvas: OffscreenCanvasLike | null) => {});
  const markDirtySpy = vi.fn(() => {});
  const renderSpy = vi.fn(() => {});
  const setTouchAimGuideSpy = vi.fn(() => {});
  const setAimGuideSpy = vi.fn(() => {});
  const syncedEvents: SimEvent[] = [];

  return {
    rebuildMapSpy,
    resizeSpy,
    setHudCanvasSpy,
    markDirtySpy,
    renderSpy,
    setTouchAimGuideSpy,
    setAimGuideSpy,
    syncedEvents,
    rebuildMap: rebuildMapSpy,
    resize: resizeSpy,
    sync(_snap: WorldSnapshot, events: readonly SimEvent[], _dt: number) {
      for (let i = 0; i < events.length; i += 1) {
        syncedEvents.push(events[i]!);
      }
    },
    render: renderSpy,
    setHudOverlayCanvas: setHudCanvasSpy,
    markHudOverlayDirty: markDirtySpy,
    setTouchAimGuide: setTouchAimGuideSpy,
    setAimGuide: setAimGuideSpy,
    worldToScreen() {
      return { x: 422, y: 195, visible: true };
    },
    dispose() {},
  };
}

function rectsOverlap(
  a: SafeButtonRect,
  b: { left: number; top: number; right: number; bottom: number },
): boolean {
  const aRight = a.x + a.w;
  const aBottom = a.y + a.h;
  return a.x < b.right && aRight > b.left && a.y < b.bottom && aBottom > b.top;
}

function rectGap(
  a: SafeButtonRect,
  b: { left: number; top: number; right: number; bottom: number },
): number {
  const dx = Math.max(0, b.left - (a.x + a.w), a.x - b.right);
  const dy = Math.max(0, b.top - (a.y + a.h), a.y - b.bottom);
  return Math.hypot(dx, dy);
}

describe('WeChat MiniGame zero-DOM shell (M3 / M4)', () => {
  it('cold-starts in pure Node without DOM and renders first hideout HUD frame cleanly', () => {
    const g = globalThis as Record<string, unknown>;
    expect(g['document']).toBeUndefined();
    expect(g['window']).toBeUndefined();

    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    expect(runtime.session.getScreen()).toBe('hideout');
    expect(runtime.session.getWorld().getMapId()).toBe('hideout_yard');
    expect(spyRenderer.setHudCanvasSpy).toHaveBeenCalledTimes(1);
    expect(spyRenderer.markDirtySpy).toHaveBeenCalled();
    expect(spyRenderer.renderSpy).toHaveBeenCalledTimes(1);
    expect(harness.getDrawOpCount()).toBeGreaterThan(5);

    const layout = runtime.getLastHudLayout();
    // V1: persistent HUD <= 12% of viewport area
    expect(layout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    // V1: strictly zero text rendered in top 15% clearance band
    const top15Y = layout.height * 0.15;
    const textInTop15 = harness.textDraws.filter((t) => t.y < top15Y);
    expect(textInTop15).toEqual([]);

    runtime.stepFrame(0.016);
    expect(spyRenderer.renderSpy).toHaveBeenCalledTimes(2);

    runtime.dispose();
  });

  it('maintains >= 8px clearance and zero overlap against native WeChat capsule across landscape viewports', () => {
    const cases: readonly {
      name: string;
      width: number;
      height: number;
      menuRect: WxMenuButtonRect;
    }[] = [
      {
        name: '844x390 iPhone landscape',
        width: 844,
        height: 390,
        menuRect: { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 },
      },
      {
        name: '667x375 compact landscape',
        width: 667,
        height: 375,
        menuRect: { left: 570, top: 10, width: 87, height: 32, right: 657, bottom: 42 },
      },
      {
        name: 'narrow fallback landscape (drops below capsule)',
        width: 360,
        height: 240,
        menuRect: { left: 75, top: 6, width: 275, height: 32, right: 350, bottom: 38 },
      },
    ];

    for (const tc of cases) {
      const insets = computeCapsuleSafeInsets(tc.width, tc.height, tc.menuRect);

      // All 3 top icon buttons (map / mute / pause) are strictly 36x36px
      expect(insets.mapRect.w, tc.name).toBe(36);
      expect(insets.mapRect.h, tc.name).toBe(36);
      expect(insets.muteRect.w, tc.name).toBe(36);
      expect(insets.muteRect.h, tc.name).toBe(36);
      expect(insets.pauseRect.w, tc.name).toBe(36);
      expect(insets.pauseRect.h, tc.name).toBe(36);

      // Zero overlap & >= 8px clearance against native capsule for all 3 top icon buttons
      expect(rectsOverlap(insets.mapRect, tc.menuRect), tc.name).toBe(false);
      expect(rectsOverlap(insets.muteRect, tc.menuRect), tc.name).toBe(false);
      expect(rectsOverlap(insets.pauseRect, tc.menuRect), tc.name).toBe(false);
      expect(rectGap(insets.mapRect, tc.menuRect), tc.name).toBeGreaterThanOrEqual(8);
      expect(rectGap(insets.muteRect, tc.menuRect), tc.name).toBeGreaterThanOrEqual(8);
      expect(rectGap(insets.pauseRect, tc.menuRect), tc.name).toBeGreaterThanOrEqual(8);
      expect(insets.minGapToCapsule, tc.name).toBeGreaterThanOrEqual(8);

      // Zero overlap between map, mute, and pause buttons themselves
      expect(
        rectsOverlap(insets.mapRect, {
          left: insets.muteRect.x,
          top: insets.muteRect.y,
          right: insets.muteRect.x + insets.muteRect.w,
          bottom: insets.muteRect.y + insets.muteRect.h,
        }),
        tc.name,
      ).toBe(false);
      expect(
        rectsOverlap(insets.muteRect, {
          left: insets.pauseRect.x,
          top: insets.pauseRect.y,
          right: insets.pauseRect.x + insets.pauseRect.w,
          bottom: insets.pauseRect.y + insets.pauseRect.h,
        }),
        tc.name,
      ).toBe(false);

      // Fully inside viewport
      expect(insets.mapRect.x, tc.name).toBeGreaterThanOrEqual(0);
      expect(insets.mapRect.y, tc.name).toBeGreaterThanOrEqual(0);
      expect(insets.muteRect.x, tc.name).toBeGreaterThanOrEqual(0);
      expect(insets.muteRect.y, tc.name).toBeGreaterThanOrEqual(0);
      expect(insets.pauseRect.x + insets.pauseRect.w, tc.name).toBeLessThanOrEqual(tc.width);
      expect(insets.pauseRect.y + insets.pauseRect.h, tc.name).toBeLessThanOrEqual(tc.height);
    }
  });

  it('dispatches hideout deploy, mute/pause toggles, loot slots & touch hotzones accurately', () => {
    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    // 0. Cold-start title cover -> tap "进入" to enter active hideout
    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title');
    expect(enterBtn).toBeDefined();
    expect(enterBtn!.h).toBeGreaterThanOrEqual(48);
    harness.emitTouchStart(
      enterBtn!.x + enterBtn!.w * 0.5,
      enterBtn!.y + enterBtn!.h * 0.5,
      0,
    );
    harness.emitTouchEnd(
      enterBtn!.x + enterBtn!.w * 0.5,
      enterBtn!.y + enterBtn!.h * 0.5,
      0,
    );
    expect(runtime.session.getHudViewModel().titleCoverVisible).toBe(false);

    // 1. Tap hideout bottom "出发" quick button -> opens deploy map picker -> tap "货巷"
    const hideoutLayout = runtime.getLastHudLayout();
    expect(hideoutLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    expect(hideoutLayout.hitRects.find((r) => r.id === 'hideout-stash')).toBeDefined();
    expect(hideoutLayout.hitRects.find((r) => r.id === 'hideout-workbench')).toBeDefined();
    expect(hideoutLayout.hitRects.find((r) => r.id === 'hideout-mirror')).toBeDefined();
    const deployBtn = hideoutLayout.hitRects.find((r) => r.id === 'hideout-deploy');
    expect(deployBtn).toBeDefined();
    expect(deployBtn!.w).toBeGreaterThanOrEqual(48);
    expect(deployBtn!.h).toBeGreaterThanOrEqual(48);

    harness.emitTouchStart(
      deployBtn!.x + deployBtn!.w * 0.5,
      deployBtn!.y + deployBtn!.h * 0.5,
      1,
    );
    harness.emitTouchEnd(
      deployBtn!.x + deployBtn!.w * 0.5,
      deployBtn!.y + deployBtn!.h * 0.5,
      1,
    );

    const busAlleyBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-deploy-bus_alley');
    expect(busAlleyBtn).toBeDefined();
    expect(busAlleyBtn!.h).toBeGreaterThanOrEqual(48);
    harness.emitTouchStart(
      busAlleyBtn!.x + busAlleyBtn!.w * 0.5,
      busAlleyBtn!.y + busAlleyBtn!.h * 0.5,
      1,
    );
    harness.emitTouchEnd(
      busAlleyBtn!.x + busAlleyBtn!.w * 0.5,
      busAlleyBtn!.y + busAlleyBtn!.h * 0.5,
      1,
    );

    expect(runtime.session.getScreen()).toBe('raid');
    expect(runtime.session.getWorld().getMapId()).toBe('bus_alley');
    expect(spyRenderer.rebuildMapSpy).toHaveBeenCalledTimes(1);

    // 2. Verify raid hotbar & touch action button ergonomic dimensions (>= 48x48)
    const raidLayout = runtime.getLastHudLayout();
    const rollBtn = raidLayout.hitRects.find((r) => r.id === 'btn-roll');
    const reloadBtn = raidLayout.hitRects.find((r) => r.id === 'btn-reload');
    const bagBtn = raidLayout.hitRects.find((r) => r.id === 'slot-bag');
    const muteBtn = raidLayout.hitRects.find((r) => r.id === 'btn-mute');
    const pauseBtn = raidLayout.hitRects.find((r) => r.id === 'btn-pause');

    expect(rollBtn!.w).toBeGreaterThanOrEqual(48);
    expect(rollBtn!.h).toBeGreaterThanOrEqual(48);
    expect(reloadBtn!.w).toBeGreaterThanOrEqual(48);
    expect(reloadBtn!.h).toBeGreaterThanOrEqual(48);
    expect(bagBtn!.w).toBeGreaterThanOrEqual(48);
    expect(bagBtn!.h).toBeGreaterThanOrEqual(48);

    // 3. Tap Mute button -> toggles profile muted state
    expect(runtime.session.getProfile().muted).toBe(false);
    harness.emitTouchStart(muteBtn!.x + 18, muteBtn!.y + 18, 2);
    expect(runtime.session.getProfile().muted).toBe(true);
    expect(runtime.audio.isMuted()).toBe(true);

    // 4. Tap Pause button -> pauses & exposes resume button (>= 44px height), tap Resume -> unpauses
    harness.emitTouchStart(pauseBtn!.x + 18, pauseBtn!.y + 18, 3);
    expect(runtime.session.getHudViewModel().paused).toBe(true);
    const resumeBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-resume');
    expect(resumeBtn).toBeDefined();
    expect(resumeBtn!.h).toBeGreaterThanOrEqual(44);
    harness.emitTouchStart(resumeBtn!.x + resumeBtn!.w * 0.5, resumeBtn!.y + resumeBtn!.h * 0.5, 4);
    expect(runtime.session.getHudViewModel().paused).toBe(false);

    // 5. Bag-only toggle exposes >= 36x36 close button (V8)
    harness.emitTouchStart(bagBtn!.x + 24, bagBtn!.y + 24, 5);
    const closeBagBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag');
    expect(closeBagBtn).toBeDefined();
    expect(closeBagBtn!.w).toBeGreaterThanOrEqual(36);
    expect(closeBagBtn!.h).toBeGreaterThanOrEqual(36);
    harness.emitTouchStart(closeBagBtn!.x + 18, closeBagBtn!.y + 18, 6);
    expect(runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag')).toBeUndefined();

    // 6. Walk with floating left joystick toward nearest container (crate_north)
    //    until anchored interact button appears (>= 44px height), tap it to open loot overlay!
    const world = runtime.session.getWorld();
    const targetContainer = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;
    expect(targetContainer).toBeDefined();

    harness.emitTouchStart(140, 240, 10);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') {
        break;
      }
      const dx = targetContainer.x - snap.player.x;
      const dz = targetContainer.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 44, 240 + (dz / dist) * 44, 10);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 10);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact');
    expect(interactBtn).toBeDefined();
    expect(interactBtn!.h).toBeGreaterThanOrEqual(44);

    // Tap anchored interact button -> opens container
    harness.emitTouchStart(
      interactBtn!.x + interactBtn!.w * 0.5,
      interactBtn!.y + interactBtn!.h * 0.5,
      7,
    );
    harness.emitTouchEnd(
      interactBtn!.x + interactBtn!.w * 0.5,
      interactBtn!.y + interactBtn!.h * 0.5,
      7,
    );
    expect(runtime.session.getHudViewModel().openContainerId).toBe(targetContainer.id);

    // Advance frames so first slot reveals
    for (let i = 0; i < 40; i += 1) {
      runtime.stepFrame(0.03);
    }

    const lootLayout = runtime.getLastHudLayout();
    const closeLootBtn = lootLayout.hitRects.find((r) => r.id === 'btn-close-loot');
    expect(closeLootBtn).toBeDefined();
    expect(closeLootBtn!.w).toBeGreaterThanOrEqual(36);
    expect(closeLootBtn!.h).toBeGreaterThanOrEqual(36);

    const lootSlotBtn = lootLayout.hitRects.find((r) => r.id.startsWith('loot-slot-'));
    expect(lootSlotBtn).toBeDefined();
    expect(lootSlotBtn!.w).toBeGreaterThanOrEqual(48);
    expect(lootSlotBtn!.h).toBeGreaterThanOrEqual(48);

    // Tap revealed loot slot -> takes item
    harness.emitTouchStart(lootSlotBtn!.x + 24, lootSlotBtn!.y + 24, 8);
    // Tap close button -> closes overlay
    harness.emitTouchStart(closeLootBtn!.x + 18, closeLootBtn!.y + 18, 9);
    expect(runtime.session.getHudViewModel().openContainerId).toBeNull();

    // Right aim/fire stick + touch cancel releases cleanly (F1)
    harness.emitTouchStart(640, 240, 11);
    harness.emitTouchMove(685, 240, 11);
    runtime.stepFrame(0.016);
    harness.emitTouchCancel(685, 240, 11);
    runtime.stepFrame(0.016);

    runtime.dispose();
  });

  it('locks session read-only and never writes when wx.getStorageSync throws (LL-015)', () => {
    const harness = createMockWxApi({ throwOnRead: true });
    const storage = createWxStorageAdapter(harness.wxApi);

    // Storage adapter MUST propagate read errors directly (never swallow to null)
    expect(() => storage.read(PROFILE_STORAGE_KEY)).toThrow('WeChat storage I/O corrupted');

    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    expect(runtime.session.isReadOnlyLocked).toBe(true);
    expect(runtime.session.getHudViewModel().readOnlyNotice).toBe('只读');

    // Even when mutating profile state (mute toggle), setStorageSync MUST NEVER be called
    const muteBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-mute')!;
    harness.emitTouchStart(muteBtn.x + 18, muteBtn.y + 18, 1);
    expect(harness.setStorageSpy).not.toHaveBeenCalled();

    runtime.dispose();
  });

  it('renders cold-start title cover with zero text in top 15% and dismisses with welcome honk on "进入"', () => {
    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    expect(runtime.session.getHudViewModel().titleCoverVisible).toBe(true);
    const layout = runtime.getLastHudLayout();
    const top15Y = layout.height * 0.15;
    expect(harness.textDraws.filter((t) => t.y < top15Y)).toEqual([]);
    expect(harness.textDraws.some((t) => t.text === '大鹅摸金')).toBe(true);
    expect(harness.textDraws.some((t) => t.text === '进入')).toBe(true);
    expect(layout.hudAreaRatio).toBeLessThanOrEqual(0.12);

    const enterBtn = layout.hitRects.find((r) => r.id === 'btn-enter-title');
    expect(enterBtn).toBeDefined();
    expect(enterBtn!.h).toBeGreaterThanOrEqual(48);

    spyRenderer.syncedEvents.length = 0;
    harness.emitTouchStart(
      enterBtn!.x + enterBtn!.w * 0.5,
      enterBtn!.y + enterBtn!.h * 0.5,
      1,
    );

    expect(runtime.session.getHudViewModel().titleCoverVisible).toBe(false);
    expect(
      spyRenderer.syncedEvents.some((ev) => ev.type === 'goose_honk' && ev.isPlayer === true),
    ).toBe(true);

    // Hideout 4-station bottom bar now visible and <= 12% HUD area
    const postLayout = runtime.getLastHudLayout();
    expect(postLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    expect(postLayout.hitRects.find((r) => r.id === 'hideout-mirror')).toBeDefined();

    runtime.dispose();
  });

  it('switches feather color & helmet in hideout mirror and persists cosmetics across boots', () => {
    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    const mirrorBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-mirror')!;
    expect(mirrorBtn).toBeDefined();
    harness.emitTouchStart(mirrorBtn.x + mirrorBtn.w * 0.5, mirrorBtn.y + mirrorBtn.h * 0.5, 2);

    const mirrorLayout = runtime.getLastHudLayout();
    const creamBtn = mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-feather-cream');
    const hardhatBtn = mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-helmet-hardhat');
    expect(creamBtn).toBeDefined();
    expect(hardhatBtn).toBeDefined();
    expect(creamBtn!.h).toBeGreaterThanOrEqual(44);
    expect(hardhatBtn!.h).toBeGreaterThanOrEqual(44);

    harness.emitTouchStart(creamBtn!.x + creamBtn!.w * 0.5, creamBtn!.y + creamBtn!.h * 0.5, 3);
    harness.emitTouchStart(
      hardhatBtn!.x + hardhatBtn!.w * 0.5,
      hardhatBtn!.y + hardhatBtn!.h * 0.5,
      4,
    );

    expect(runtime.session.getProfile().cosmetic).toEqual({
      featherColor: 'cream',
      helmetStyle: 'hardhat',
    });
    expect(harness.setStorageSpy).toHaveBeenCalled();

    runtime.dispose();

    // Reboot against the same WeChat storage -> persisted cosmetic restored
    const runtime2 = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });
    expect(runtime2.session.getProfile().cosmetic).toEqual({
      featherColor: 'cream',
      helmetStyle: 'hardhat',
    });
    runtime2.dispose();
  });

  it('deploys to second map "南港" (freight_yard) and supports workbench dual upgrades, weapon switch & dual goals', () => {
    const harness = createMockWxApi();
    harness.storage.set(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        cash: 150,
        stash: [
          { uid: 'w1', itemId: 'wrench', count: 1 },
          { uid: 'w2', itemId: 'wrench', count: 1 },
          { uid: 'b1', itemId: 'battery', count: 1 },
          { uid: 'g1', itemId: 'gold_egg', count: 1 },
        ],
        stashUpgraded: false,
        bagUpgraded: false,
        safeboxUpgraded: false,
        shotgunUnlocked: false,
        unlockedWeapons: ['short_rifle'],
        equippedWeapon: 'short_rifle',
        unlockedMods: [],
        equippedMods: { optic: false, extMag: false, silencer: false },
        armorTier: 0,
        armorDurability: 0,
        grenades: 1,
        goalClaimed: false,
        goal2Claimed: false,
        completedGoalIds: [],
        defeatedBosses: [],
        unlockedVaults: [],
        collectedTrophyIds: [],
        cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
        selectedMapId: 'bus_alley',
        settledRunIds: [],
        appliedOpIds: [],
        muted: false,
      }),
    );

    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    // Open workbench: verify dual goals + dual upgrades buttons >= 44px height
    const wbBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-workbench')!;
    harness.emitTouchStart(wbBtn.x + wbBtn.w * 0.5, wbBtn.y + wbBtn.h * 0.5, 2);

    let wbLayout = runtime.getLastHudLayout();
    const goal1Btn = wbLayout.hitRects.find((r) => r.id === 'btn-claim-goal');
    const goal2Btn = wbLayout.hitRects.find((r) => r.id === 'btn-claim-secondary-goal');
    const bagMatBtn = wbLayout.hitRects.find((r) => r.id === 'btn-upgrade-material');
    const sgMatBtn = wbLayout.hitRects.find((r) => r.id === 'btn-shotgun-material');
    expect(goal1Btn).toBeDefined();
    expect(goal2Btn).toBeDefined();
    expect(bagMatBtn).toBeDefined();
    expect(sgMatBtn).toBeDefined();
    expect(goal1Btn!.h).toBeGreaterThanOrEqual(44);
    expect(goal2Btn!.h).toBeGreaterThanOrEqual(44);
    expect(bagMatBtn!.h).toBeGreaterThanOrEqual(44);
    expect(sgMatBtn!.h).toBeGreaterThanOrEqual(44);

    // Claim primary & secondary goals (re-query layout after rolling goal shift) + buy bag upgrade + unlock pump_shotgun
    harness.emitTouchStart(goal1Btn!.x + goal1Btn!.w * 0.5, goal1Btn!.y + goal1Btn!.h * 0.5, 3);
    const goal2BtnAfterRoll = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-claim-secondary-goal');
    expect(goal2BtnAfterRoll).toBeDefined();
    harness.emitTouchStart(
      goal2BtnAfterRoll!.x + goal2BtnAfterRoll!.w * 0.5,
      goal2BtnAfterRoll!.y + goal2BtnAfterRoll!.h * 0.5,
      4,
    );
    harness.emitTouchStart(bagMatBtn!.x + bagMatBtn!.w * 0.5, bagMatBtn!.y + bagMatBtn!.h * 0.5, 5);
    harness.emitTouchStart(sgMatBtn!.x + sgMatBtn!.w * 0.5, sgMatBtn!.y + sgMatBtn!.h * 0.5, 6);

    expect(runtime.session.getProfile().goalClaimed).toBe(true);
    expect(runtime.session.getProfile().goal2Claimed).toBe(true);
    expect(runtime.session.getProfile().bagUpgraded).toBe(true);
    expect(runtime.session.getProfile().shotgunUnlocked).toBe(true);
    expect(runtime.session.getProfile().equippedWeapon).toBe('pump_shotgun');

    // Switch weapon between short_rifle and pump_shotgun
    wbLayout = runtime.getLastHudLayout();
    const equipRifleBtn = wbLayout.hitRects.find((r) => r.id === 'btn-equip-short_rifle');
    const equipShotgunBtn = wbLayout.hitRects.find((r) => r.id === 'btn-equip-pump_shotgun');
    expect(equipRifleBtn).toBeDefined();
    expect(equipShotgunBtn).toBeDefined();
    expect(equipRifleBtn!.h).toBeGreaterThanOrEqual(44);
    expect(equipShotgunBtn!.h).toBeGreaterThanOrEqual(44);

    harness.emitTouchStart(
      equipRifleBtn!.x + equipRifleBtn!.w * 0.5,
      equipRifleBtn!.y + equipRifleBtn!.h * 0.5,
      7,
    );
    expect(runtime.session.getProfile().equippedWeapon).toBe('short_rifle');
    harness.emitTouchStart(
      equipShotgunBtn!.x + equipShotgunBtn!.w * 0.5,
      equipShotgunBtn!.y + equipShotgunBtn!.h * 0.5,
      8,
    );
    expect(runtime.session.getProfile().equippedWeapon).toBe('pump_shotgun');

    // Close workbench -> tap "出发" -> select "南港" (freight_yard)
    const closeWb = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-workbench')!;
    harness.emitTouchStart(closeWb.x + closeWb.w * 0.5, closeWb.y + closeWb.h * 0.5, 9);

    const deployBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-deploy')!;
    harness.emitTouchStart(deployBtn.x + deployBtn.w * 0.5, deployBtn.y + deployBtn.h * 0.5, 10);

    const freightBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-deploy-freight_yard');
    expect(freightBtn).toBeDefined();
    expect(freightBtn!.h).toBeGreaterThanOrEqual(48);
    harness.emitTouchStart(
      freightBtn!.x + freightBtn!.w * 0.5,
      freightBtn!.y + freightBtn!.h * 0.5,
      11,
    );

    expect(runtime.session.getScreen()).toBe('raid');
    expect(runtime.session.getWorld().getMapId()).toBe('freight_yard');
    expect(runtime.session.getHudViewModel().weaponId).toBe('pump_shotgun');
    expect(spyRenderer.rebuildMapSpy).toHaveBeenCalledTimes(1);
    expect(spyRenderer.rebuildMapSpy.mock.calls[0]?.[0]?.id).toBe('freight_yard');

    runtime.dispose();
  });

  it('tracks multi-touch by identifier: releasing left stick zeroes moveX/moveZ next frame while right aim stays active', () => {
    const harness = createMockWxApi();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');

    // Simultaneous left move stick (id=10) + right aim/fire stick (id=20)
    harness.emitTouchStart(140, 220, 10);
    harness.emitTouchMove(184, 220, 10); // push right
    harness.emitTouchStart(640, 220, 20);
    harness.emitTouchMove(640, 265, 20); // aim +Z and pull past firing threshold

    runtime.stepFrame(0.016);
    const inputBoth = stepSpy.mock.calls[0]?.[1];
    expect(inputBoth).toBeDefined();
    expect(inputBoth!.moveX).toBeGreaterThan(0.8);
    expect(inputBoth!.firing).toBe(true);

    // Release ONLY left finger (id=10); right finger (id=20) remains held
    harness.emitTouchEnd(184, 220, 10);

    runtime.stepFrame(0.016);
    const inputAfterLeftUp = stepSpy.mock.calls[1]?.[1];
    expect(inputAfterLeftUp).toBeDefined();
    expect(inputAfterLeftUp!.moveX).toBe(0);
    expect(inputAfterLeftUp!.moveZ).toBe(0);
    expect(inputAfterLeftUp!.firing).toBe(true);

    // Continue steering right stick (id=20) -> aim updates independently while movement stays zero
    const snapNow = runtime.session.getWorld().getSnapshot();
    harness.emitTouchMove(686, 220, 20); // aim +X
    runtime.stepFrame(0.016);
    const inputRightOnly = stepSpy.mock.calls[2]?.[1];
    expect(inputRightOnly!.moveX).toBe(0);
    expect(inputRightOnly!.moveZ).toBe(0);
    expect(inputRightOnly!.aimX).toBeGreaterThan(snapNow.player.x + 5);
    expect(inputRightOnly!.firing).toBe(true);

    harness.emitTouchEnd(686, 220, 20);
    runtime.dispose();
  });

  it('draws directional red damage arc on hit_player(fromX, fromZ) without error and fades over 380ms', () => {
    const harness = createMockWxApi();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const origStep = runtime.session.step.bind(runtime.session);
    const stepSpy = vi.spyOn(runtime.session, 'step').mockImplementationOnce((dt, input) => {
      const base = origStep(dt, input);
      const p = runtime.session.getWorld().getSnapshot().player;
      return base.concat([
        {
          type: 'hit_player',
          x: p.x,
          z: p.z,
          damage: 14,
          fromX: p.x + 6,
          fromZ: p.z + 2,
        },
      ]);
    });

    harness.arcDraws.length = 0;
    expect(() => runtime.stepFrame(0.016)).not.toThrow();
    expect(stepSpy).toHaveBeenCalledTimes(1);

    const redArcDraws = harness.arcDraws.filter(
      (a) => a.strokeStyle.includes('224, 58, 42') || a.strokeStyle.includes('255, 82, 62'),
    );
    expect(redArcDraws.length).toBeGreaterThanOrEqual(2);

    // Advance past 380ms -> damage arc fades cleanly to null
    for (let i = 0; i < 12; i += 1) {
      expect(() => runtime.stepFrame(0.04)).not.toThrow();
    }
    harness.arcDraws.length = 0;
    runtime.stepFrame(0.016);
    const redArcAfterFade = harness.arcDraws.filter(
      (a) => a.strokeStyle.includes('224, 58, 42') || a.strokeStyle.includes('255, 82, 62'),
    );
    expect(redArcAfterFade).toEqual([]);

    runtime.dispose();
  });

  it('enforces >= 8px capsule clearance on 36x36 top icons while expanding transparent hit zones to 44x44px', () => {
    const harness = createMockWxApi({
      width: 844,
      height: 390,
      menuRect: { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 },
    });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    const layout = runtime.getLastHudLayout();
    const { muteRect, pauseRect, minGapToCapsule } = layout.capsuleInsets;

    // Visual 36x36 with >= 8px clearance to WeChat capsule
    expect(muteRect.w).toBe(36);
    expect(muteRect.h).toBe(36);
    expect(pauseRect.w).toBe(36);
    expect(pauseRect.h).toBe(36);
    expect(minGapToCapsule).toBeGreaterThanOrEqual(8);

    // Transparent hit zones expanded to 44x44px
    const muteHit = layout.hitRects.find((r) => r.id === 'btn-mute')!;
    const pauseHit = layout.hitRects.find((r) => r.id === 'btn-pause')!;
    expect(muteHit.w).toBeGreaterThanOrEqual(44);
    expect(muteHit.h).toBeGreaterThanOrEqual(44);
    expect(pauseHit.w).toBeGreaterThanOrEqual(44);
    expect(pauseHit.h).toBeGreaterThanOrEqual(44);

    // Tapping 2px outside the left visual edge of mute (still inside 44x44 hit zone) triggers mute!
    expect(runtime.session.getProfile().muted).toBe(false);
    harness.emitTouchStart(muteRect.x - 2, muteRect.y + 18, 1);
    expect(runtime.session.getProfile().muted).toBe(true);

    // Tapping 2px above the top visual edge of pause (still inside 44x44 hit zone) triggers pause!
    expect(runtime.session.getHudViewModel().paused).toBe(false);
    harness.emitTouchStart(pauseRect.x + 18, pauseRect.y - 2, 2);
    expect(runtime.session.getHudViewModel().paused).toBe(true);

    runtime.dispose();
  });

  it('auto-rotates player aim toward left-stick movement (north / west) when right aim stick is idle', () => {
    const harness = createMockWxApi();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    // Push left stick NORTH (-Z) only
    harness.emitTouchStart(140, 220, 10);
    harness.emitTouchMove(140, 174, 10); // dy = -46 -> moveZ = -1
    for (let i = 0; i < 12; i += 1) {
      runtime.stepFrame(0.03);
    }
    const snapNorth = runtime.session.getWorld().getSnapshot();
    // Aiming north (-Z): sin(aimYaw) < -0.85, aimZ < player.z - 4
    expect(Math.sin(snapNorth.player.aimYaw)).toBeLessThan(-0.85);
    expect(snapNorth.player.aimZ).toBeLessThan(snapNorth.player.z - 4);

    // Now steer left stick WEST (-X) only
    harness.emitTouchMove(94, 220, 10); // dx = -46 -> moveX = -1
    for (let i = 0; i < 12; i += 1) {
      runtime.stepFrame(0.03);
    }
    const snapWest = runtime.session.getWorld().getSnapshot();
    // Aiming west (-X): cos(aimYaw) < -0.85, aimX < player.x - 4 (no longer locked to +X!)
    expect(Math.cos(snapWest.player.aimYaw)).toBeLessThan(-0.85);
    expect(snapWest.player.aimX).toBeLessThan(snapWest.player.x - 4);

    harness.emitTouchEnd(94, 220, 10);
    runtime.dispose();
  });

  it('spawns floating right-half aim stick anywhere on blank right half, fires past 0.28 threshold, and supports hold-to-auto-fire', () => {
    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');

    // 1. Touch blank right-half area (x=540, y=150) well away from bottom-right corner, pull 16px (16/44 = 0.36 > 0.28)
    harness.emitTouchStart(540, 150, 31);
    harness.emitTouchMove(556, 150, 31);
    runtime.stepFrame(0.016);

    const inputDragFire = stepSpy.mock.calls[0]?.[1];
    expect(inputDragFire).toBeDefined();
    expect(inputDragFire!.firing).toBe(true);
    expect(spyRenderer.setTouchAimGuideSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        active: true,
        firing: true,
      }),
    );

    harness.emitTouchEnd(556, 150, 31);
    runtime.stepFrame(0.016);
    expect(spyRenderer.setTouchAimGuideSpy).toHaveBeenLastCalledWith(null);

    // 2. Press and hold center without dragging for >= 120ms -> auto-fires continuously!
    harness.emitTouchStart(600, 200, 32);
    for (let i = 0; i < 6; i += 1) {
      runtime.stepFrame(0.03); // total 180ms >= 120ms
    }
    const lastHoldCall = stepSpy.mock.calls[stepSpy.mock.calls.length - 1]?.[1];
    expect(lastHoldCall?.firing).toBe(true);
    harness.emitTouchEnd(600, 200, 32);

    runtime.dispose();
  });

  it('deploys into desert_depot ("沙站") and snow_outpost ("雪岭") via the 2x2 map picker', () => {
    const harness = createMockWxApi();
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    // Dismiss cold-start title cover
    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    // Open deploy picker -> verify all 4 map buttons exist with >= 48px height
    const deployBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-deploy')!;
    harness.emitTouchStart(deployBtn.x + deployBtn.w * 0.5, deployBtn.y + deployBtn.h * 0.5, 2);

    const pickerLayout = runtime.getLastHudLayout();
    const busBtn = pickerLayout.hitRects.find((r) => r.id === 'btn-deploy-bus_alley');
    const freightBtn = pickerLayout.hitRects.find((r) => r.id === 'btn-deploy-freight_yard');
    const desertBtn = pickerLayout.hitRects.find((r) => r.id === 'btn-deploy-desert_depot');
    const snowBtn = pickerLayout.hitRects.find((r) => r.id === 'btn-deploy-snow_outpost');

    expect(busBtn).toBeDefined();
    expect(freightBtn).toBeDefined();
    expect(desertBtn).toBeDefined();
    expect(snowBtn).toBeDefined();
    expect(desertBtn!.h).toBeGreaterThanOrEqual(48);
    expect(snowBtn!.h).toBeGreaterThanOrEqual(48);

    // Tap "沙站" (desert_depot)
    harness.emitTouchStart(desertBtn!.x + desertBtn!.w * 0.5, desertBtn!.y + desertBtn!.h * 0.5, 3);
    expect(runtime.session.getScreen()).toBe('raid');
    expect(runtime.session.getWorld().getMapId()).toBe('desert_depot');

    // Return to hideout -> open deploy picker -> tap "雪岭" (snow_outpost)
    runtime.session.enterHideout();
    runtime.stepFrame(0.016);
    const deployBtn2 = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-deploy')!;
    harness.emitTouchStart(deployBtn2.x + deployBtn2.w * 0.5, deployBtn2.y + deployBtn2.h * 0.5, 4);

    const snowBtn2 = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-deploy-snow_outpost')!;
    harness.emitTouchStart(snowBtn2.x + snowBtn2.w * 0.5, snowBtn2.y + snowBtn2.h * 0.5, 5);
    expect(runtime.session.getScreen()).toBe('raid');
    expect(runtime.session.getWorld().getMapId()).toBe('snow_outpost');
    expect(runtime.session.getProfile().selectedMapId).toBe('snow_outpost');

    runtime.dispose();
  });

  it('preserves concurrent multi-touch: tapping roll/reload never interrupts held left movement, and toggling left stick never interrupts right firing', () => {
    const harness = createMockWxApi();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');
    const raidLayout = runtime.getLastHudLayout();
    const rollBtn = raidLayout.hitRects.find((r) => r.id === 'btn-roll')!;
    const reloadBtn = raidLayout.hitRects.find((r) => r.id === 'btn-reload')!;
    expect(rollBtn).toBeDefined();
    expect(reloadBtn).toBeDefined();

    // 1. Hold left move stick (id=100) pushing east (+X)
    harness.emitTouchStart(140, 220, 100);
    harness.emitTouchMove(184, 220, 100);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[0]?.[1].moveX).toBeGreaterThan(0.8);

    // While left finger (id=100) stays held, right thumb (id=101) taps Roll and releases!
    harness.emitTouchStart(rollBtn.x + rollBtn.w * 0.5, rollBtn.y + rollBtn.h * 0.5, 101);
    harness.emitTouchEnd(rollBtn.x + rollBtn.w * 0.5, rollBtn.y + rollBtn.h * 0.5, 101);
    runtime.stepFrame(0.016);

    const inputDuringRoll = stepSpy.mock.calls[1]?.[1];
    expect(inputDuringRoll?.rollPressed).toBe(true);
    expect(inputDuringRoll?.moveX).toBeGreaterThan(0.8);

    // Next frame: left movement MUST still remain active (not dropped!)
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[2]?.[1].moveX).toBeGreaterThan(0.8);

    // Tap Reload (id=102) and release while left finger (id=100) stays held
    harness.emitTouchStart(reloadBtn.x + reloadBtn.w * 0.5, reloadBtn.y + reloadBtn.h * 0.5, 102);
    harness.emitTouchEnd(reloadBtn.x + reloadBtn.w * 0.5, reloadBtn.y + reloadBtn.h * 0.5, 102);
    runtime.stepFrame(0.016);
    const inputDuringReload = stepSpy.mock.calls[3]?.[1];
    expect(inputDuringReload?.reloadPressed).toBe(true);
    expect(inputDuringReload?.moveX).toBeGreaterThan(0.8);

    // 2. Engage right aim+fire (id=200), then release and re-press left stick (id=100 -> id=103) -> right firing NEVER drops!
    harness.emitTouchStart(600, 220, 200);
    harness.emitTouchMove(630, 220, 200);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[4]?.[1].firing).toBe(true);
    expect(stepSpy.mock.calls[4]?.[1].moveX).toBeGreaterThan(0.8);

    harness.emitTouchEnd(184, 220, 100);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[5]?.[1].moveX).toBe(0);
    expect(stepSpy.mock.calls[5]?.[1].firing).toBe(true);

    harness.emitTouchStart(140, 220, 103);
    harness.emitTouchMove(140, 174, 103);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[6]?.[1].moveZ).toBeLessThan(-0.8);
    expect(stepSpy.mock.calls[6]?.[1].firing).toBe(true);

    harness.emitTouchEnd(140, 174, 103);
    harness.emitTouchEnd(630, 220, 200);
    runtime.dispose();
  });

  it('Astra P0 #2: includes active dual floating joysticks in exact union persistent HUD area and stays strictly <= 12% on 844x390 landscape', () => {
    // Verify exact rectangle-union sweep helper first (overlap deduplication)
    const unionArea = computeRectUnionArea(
      [
        { x: 0, y: 0, w: 100, h: 100 },
        { x: 50, y: 0, w: 100, h: 100 },
      ],
      844,
      390,
    );
    expect(unionArea).toBe(15000);

    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const idleLayout = runtime.getLastHudLayout();
    expect(idleLayout.activeSticksIncluded).toBe(0);
    expect(idleLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);

    // Activate BOTH left move stick and right aim stick simultaneously
    harness.emitTouchStart(140, 240, 51);
    harness.emitTouchMove(176, 240, 51);
    harness.emitTouchStart(640, 240, 52);
    harness.emitTouchMove(676, 240, 52);
    runtime.stepFrame(0.016);

    const activeLayout = runtime.getLastHudLayout();
    const metrics = runtime.hud.computeHudMetrics();
    expect(activeLayout.activeSticksIncluded).toBe(2);
    expect(metrics.activeSticksIncluded).toBe(2);
    // Persistent area MUST strictly increase once both floating joysticks are active
    expect(activeLayout.persistentAreaPx).toBeGreaterThan(idleLayout.persistentAreaPx + 8000);
    // Strict redline <= 12% (and comfortably <= 11.5%) even with BOTH joysticks active!
    expect(activeLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    expect(metrics.hudAreaRatio).toBeLessThanOrEqual(0.12);

    // Top 15% still strictly zero text during active combat
    const top15Y = activeLayout.height * 0.15;
    expect(harness.textDraws.filter((t) => t.y < top15Y)).toEqual([]);

    harness.emitTouchEnd(176, 240, 51);
    harness.emitTouchEnd(676, 240, 52);
    runtime.dispose();
  });

  it('toggles on-demand tactical minimap from top-right 3-icon bar (>= 8px capsule clearance, >= 44px hit) and supports right-stick drag-back cancel + setAimGuide', () => {
    const harness = createMockWxApi({
      width: 844,
      height: 390,
      menuRect: { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 },
    });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    // 1. Top-right 3-icon bar (map + mute + pause) clearance & >= 44px hit rects
    const raidLayout = runtime.getLastHudLayout();
    const mapBtn = raidLayout.hitRects.find((r) => r.id === 'btn-map');
    const muteBtn = raidLayout.hitRects.find((r) => r.id === 'btn-mute');
    const pauseBtn = raidLayout.hitRects.find((r) => r.id === 'btn-pause');
    expect(mapBtn).toBeDefined();
    expect(muteBtn).toBeDefined();
    expect(pauseBtn).toBeDefined();
    expect(mapBtn!.w).toBeGreaterThanOrEqual(44);
    expect(mapBtn!.h).toBeGreaterThanOrEqual(44);
    expect(raidLayout.capsuleInsets.minGapToCapsule).toBeGreaterThanOrEqual(8);

    // Minimap is off by default (on-demand only, never persistent!)
    expect(runtime.isMinimapOpen()).toBe(false);
    expect(raidLayout.hitRects.find((r) => r.id === 'btn-close-minimap')).toBeUndefined();

    // Tap map icon -> opens on-demand tactical minimap
    harness.emitTouchStart(mapBtn!.x + mapBtn!.w * 0.5, mapBtn!.y + mapBtn!.h * 0.5, 1);
    expect(runtime.isMinimapOpen()).toBe(true);
    const closeMapBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-minimap');
    expect(closeMapBtn).toBeDefined();
    expect(closeMapBtn!.w).toBeGreaterThanOrEqual(44);
    expect(closeMapBtn!.h).toBeGreaterThanOrEqual(44);

    // Tap close minimap -> closes cleanly
    harness.emitTouchStart(
      closeMapBtn!.x + closeMapBtn!.w * 0.5,
      closeMapBtn!.y + closeMapBtn!.h * 0.5,
      2,
    );
    expect(runtime.isMinimapOpen()).toBe(false);

    // 2. Right-stick drag past >= 0.28 fires, then drag back < 0.14 enters aimCancelled = true
    const stepSpy = vi.spyOn(runtime.session, 'step');
    harness.emitTouchStart(600, 220, 30);
    harness.emitTouchMove(620, 220, 30); // pull = 20/38 = 0.52 >= 0.28 -> firing
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[0]?.[1].firing).toBe(true);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({
        cancelled: false,
        weaponId: runtime.session.getHudViewModel().weaponId,
      }),
    );

    // Drag back near origin (< 0.14): 2/38 = 0.05 < 0.14 -> aimCancelled = true, firing stops!
    harness.textDraws.length = 0;
    harness.emitTouchMove(602, 220, 30);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[1]?.[1].firing).toBe(false);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({
        cancelled: true,
        weaponId: runtime.session.getHudViewModel().weaponId,
      }),
    );
    expect(harness.textDraws.some((t) => t.text === '取消')).toBe(true);

    // Releasing from cancelled state MUST NOT trigger tap-fire!
    harness.emitTouchEnd(602, 220, 30);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[2]?.[1].firing).toBe(false);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(false, undefined);

    runtime.dispose();
  });

  it('R-P0-2: throws grenade via bottom-bar slot-grenade (zero floating right-side grenade), keeps roll/reload >= 32px clear of right stick ring, and clamps damage floats below top 16%', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');
    const grenadeSpy = vi.spyOn(runtime.session, 'throwGrenade');
    const layout = runtime.getLastHudLayout();

    // Floating right-side btn-grenade MUST be removed; grenade lives cleanly in bottom hotbar slot-grenade (>= 44x44)
    expect(layout.hitRects.find((r) => r.id === 'btn-grenade')).toBeUndefined();
    const grenBtn = layout.hitRects.find((r) => r.id === 'slot-grenade');
    expect(grenBtn).toBeDefined();
    expect(grenBtn!.w).toBeGreaterThanOrEqual(44);
    expect(grenBtn!.h).toBeGreaterThanOrEqual(44);

    // Roll & Reload buttons sit in upper safe arc with >= 32px clearance from resting right-stick outer ring
    for (const vp of [
      { w: 844, h: 390 },
      { w: 667, h: 375 },
    ]) {
      harness.emitWindowResize(vp.w, vp.h);
      const vpLayout = runtime.getLastHudLayout();
      const stickRest = getRightStickRestCenter(vp.w, vp.h);
      const rollBtn = vpLayout.hitRects.find((r) => r.id === 'btn-roll')!;
      const reloadBtn = vpLayout.hitRects.find((r) => r.id === 'btn-reload')!;
      const rollDist =
        Math.hypot(
          rollBtn.x + rollBtn.w * 0.5 - stickRest.x,
          rollBtn.y + rollBtn.h * 0.5 - stickRest.y,
        ) -
        rollBtn.w * 0.5 -
        stickRest.radius;
      const reloadDist =
        Math.hypot(
          reloadBtn.x + reloadBtn.w * 0.5 - stickRest.x,
          reloadBtn.y + reloadBtn.h * 0.5 - stickRest.y,
        ) -
        reloadBtn.w * 0.5 -
        stickRest.radius;
      expect(rollDist, `${vp.w}x${vp.h} roll clearance`).toBeGreaterThanOrEqual(32);
      expect(reloadDist, `${vp.w}x${vp.h} reload clearance`).toBeGreaterThanOrEqual(32);
    }
    harness.emitWindowResize(844, 390);
    const grenBtnNow = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'slot-grenade')!;

    // Hold left move stick pushing east (+X)
    harness.emitTouchStart(140, 240, 80);
    harness.emitTouchMove(180, 240, 80);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[0]?.[1].moveX).toBeGreaterThan(0.8);

    // Tap bottom-bar grenade slot while left finger remains held -> throwGrenade fires and left movement continues!
    harness.emitTouchStart(
      grenBtnNow.x + grenBtnNow.w * 0.5,
      grenBtnNow.y + grenBtnNow.h * 0.5,
      81,
    );
    harness.emitTouchEnd(
      grenBtnNow.x + grenBtnNow.w * 0.5,
      grenBtnNow.y + grenBtnNow.h * 0.5,
      81,
    );
    expect(grenadeSpy).toHaveBeenCalledTimes(1);

    // Emit hit_enemy event with high y projection -> damage float MUST clamp >= 16% (62.4px)
    const origStep = runtime.session.step.bind(runtime.session);
    stepSpy.mockImplementationOnce((dt, input) => {
      const base = origStep(dt, input);
      return base.concat([
        {
          type: 'hit_enemy',
          enemyId: 'e1',
          x: 2,
          z: 2,
          damage: 36,
          crit: true,
          killed: false,
          isPlayer: true,
        },
      ]);
    });
    spyRenderer.worldToScreen = () => ({ x: 422, y: 12, visible: true });

    harness.textDraws.length = 0;
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[1]?.[1].moveX).toBeGreaterThan(0.8);

    const floatDraw = harness.textDraws.find((t) => t.text === '36!');
    expect(floatDraw).toBeDefined();
    expect(floatDraw!.y).toBeGreaterThanOrEqual(Math.ceil(390 * 0.16));

    harness.emitTouchEnd(180, 240, 80);
    runtime.dispose();
  });

  it('operates Black-Market merchant (clear junk + buy weapon/mod), workbench 4-weapon/3-mod/4-upgrade, and in-raid safebox transfers via touch hotzones', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    harness.storage.set(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        cash: 1500,
        stash: [
          { uid: 'j1', itemId: 'nut', count: 1 },
          { uid: 'j2', itemId: 'ketchup', count: 1 },
          { uid: 'b1', itemId: 'battery', count: 1 },
          { uid: 'r1', itemId: 'radio', count: 1 },
        ],
        stashUpgraded: false,
        bagUpgraded: false,
        safeboxUpgraded: false,
        shotgunUnlocked: false,
        unlockedWeapons: ['short_rifle'],
        equippedWeapon: 'short_rifle',
        unlockedMods: [],
        equippedMods: { optic: false, extMag: false, silencer: false },
        armorTier: 0,
        armorDurability: 0,
        grenades: 1,
        goalClaimed: false,
        goal2Claimed: false,
        completedGoalIds: [],
        defeatedBosses: [],
        unlockedVaults: [],
        collectedTrophyIds: [],
        cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
        selectedMapId: 'bus_alley',
        settledRunIds: [],
        appliedOpIds: [],
        muted: false,
      }),
    );

    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    // Dismiss title cover -> verify 5-station hideout bar includes Black-Market ("黑市")
    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    const merchantBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant');
    expect(merchantBtn).toBeDefined();
    expect(merchantBtn!.h).toBeGreaterThanOrEqual(48);

    // Open merchant -> tap "清仓" + buy SMG + buy Optic mod
    harness.emitTouchStart(
      merchantBtn!.x + merchantBtn!.w * 0.5,
      merchantBtn!.y + merchantBtn!.h * 0.5,
      2,
    );
    const clearJunkBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-clear-junk');
    expect(clearJunkBtn).toBeDefined();
    expect(clearJunkBtn!.h).toBeGreaterThanOrEqual(44);
    const cashBeforeClear = runtime.session.getProfile().cash;
    harness.emitTouchStart(
      clearJunkBtn!.x + clearJunkBtn!.w * 0.5,
      clearJunkBtn!.y + clearJunkBtn!.h * 0.5,
      3,
    );
    expect(runtime.session.getProfile().cash).toBeGreaterThan(cashBeforeClear);

    const buySmgBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-merchant-buy_smg');
    const buyOpticBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-merchant-buy_optic');
    expect(buySmgBtn).toBeDefined();
    expect(buyOpticBtn).toBeDefined();
    harness.emitTouchStart(buySmgBtn!.x + buySmgBtn!.w * 0.5, buySmgBtn!.y + buySmgBtn!.h * 0.5, 4);
    harness.emitTouchStart(
      buyOpticBtn!.x + buyOpticBtn!.w * 0.5,
      buyOpticBtn!.y + buyOpticBtn!.h * 0.5,
      5,
    );
    expect(runtime.session.getProfile().unlockedWeapons).toContain('smg');
    expect(runtime.session.getProfile().unlockedMods).toContain('optic');

    // Close merchant -> open workbench -> equip SMG, toggle Optic, buy Safebox & Stash upgrades
    const closeMerch = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-merchant')!;
    harness.emitTouchStart(closeMerch.x + closeMerch.w * 0.5, closeMerch.y + closeMerch.h * 0.5, 6);

    const wbBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-workbench')!;
    harness.emitTouchStart(wbBtn.x + wbBtn.w * 0.5, wbBtn.y + wbBtn.h * 0.5, 7);

    const smgBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-equip-smg');
    const opticModBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-mod-optic');
    const safeboxUpgBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-safebox-cash');
    expect(smgBtn).toBeDefined();
    expect(opticModBtn).toBeDefined();
    expect(safeboxUpgBtn).toBeDefined();

    harness.emitTouchStart(smgBtn!.x + smgBtn!.w * 0.5, smgBtn!.y + smgBtn!.h * 0.5, 8);
    harness.emitTouchStart(
      opticModBtn!.x + opticModBtn!.w * 0.5,
      opticModBtn!.y + opticModBtn!.h * 0.5,
      9,
    );
    harness.emitTouchStart(
      safeboxUpgBtn!.x + safeboxUpgBtn!.w * 0.5,
      safeboxUpgBtn!.y + safeboxUpgBtn!.h * 0.5,
      10,
    );
    expect(runtime.session.getProfile().equippedWeapon).toBe('smg');
    expect(runtime.session.getProfile().safeboxUpgraded).toBe(true);

    // Deploy into raid -> walk to nearest container, open it, then test takeLootSlotToSafebox, moveSafeboxToBag & moveBagToSafebox via touch
    runtime.session.deployRaid(20260418, 'bus_alley');
    runtime.stepFrame(0.016);
    const world = runtime.session.getWorld();
    const nearestCrate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;
    harness.emitTouchStart(140, 240, 11);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = nearestCrate.x - snap.player.x;
      const dz = nearestCrate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 11);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 11);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    expect(interactBtn).toBeDefined();
    harness.emitTouchStart(
      interactBtn.x + interactBtn.w * 0.5,
      interactBtn.y + interactBtn.h * 0.5,
      12,
    );
    for (let i = 0; i < 50; i += 1) {
      runtime.stepFrame(0.03);
    }

    // Direct stash from container into safebox via "存入" button
    const takeSafeboxBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-take-safebox');
    expect(takeSafeboxBtn).toBeDefined();
    expect(takeSafeboxBtn!.h).toBeGreaterThanOrEqual(44);
    harness.emitTouchStart(
      takeSafeboxBtn!.x + takeSafeboxBtn!.w * 0.5,
      takeSafeboxBtn!.y + takeSafeboxBtn!.h * 0.5,
      13,
    );
    expect(runtime.session.getWorld().getSnapshot().player.safebox.length).toBe(1);

    // Move item from safebox -> bag
    const firstSafeboxBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id.startsWith('safebox-slot-'));
    expect(firstSafeboxBtn).toBeDefined();
    harness.emitTouchStart(
      firstSafeboxBtn!.x + firstSafeboxBtn!.w * 0.5,
      firstSafeboxBtn!.y + firstSafeboxBtn!.h * 0.5,
      14,
    );
    expect(runtime.session.getWorld().getSnapshot().player.safebox.length).toBe(0);
    expect(runtime.session.getWorld().getSnapshot().player.bag.length).toBeGreaterThanOrEqual(1);

    // Move item from bag -> safebox
    const firstBagItemBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id.startsWith('bag-slot-'));
    expect(firstBagItemBtn).toBeDefined();
    harness.emitTouchStart(
      firstBagItemBtn!.x + firstBagItemBtn!.w * 0.5,
      firstBagItemBtn!.y + firstBagItemBtn!.h * 0.5,
      15,
    );
    expect(runtime.session.getWorld().getSnapshot().player.safebox.length).toBe(1);

    runtime.dispose();
  });

  it('P0-4: intercepts taps on 5px gaps, scanning slots, unaffordable merchant offers & locked workbench weapons via noop without closing panels', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    // 1. Merchant: tap unaffordable offer (cash = 0 -> no buy button) and 5px gap -> hits noop, stays open!
    const merchantBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
    harness.emitTouchStart(merchantBtn.x + merchantBtn.w * 0.5, merchantBtn.y + merchantBtn.h * 0.5, 2);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('merchant');

    const merchBackdrop = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'panel-backdrop-merchant');
    expect(merchBackdrop).toBeDefined();
    expect(merchBackdrop!.command.type).toBe('noop');

    // Tap inside unaffordable offer area (lower-right inside panel) & header/gap
    const hitUnaffordable = runtime.hud.hitTest(merchBackdrop!.x + 40, merchBackdrop!.y + 120);
    expect(hitUnaffordable?.command.type).toBe('noop');
    harness.emitTouchStart(merchBackdrop!.x + 40, merchBackdrop!.y + 120, 3);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('merchant');

    // Tap 5px gap between Clear Junk and offers grid
    const clearBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-clear-junk')!;
    harness.emitTouchStart(clearBtn.x + 20, clearBtn.y + clearBtn.h + 2, 4);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('merchant');

    // Tap blank area outside panel -> closes merchant cleanly
    harness.emitTouchStart(200, 200, 5);
    expect(runtime.session.getHideoutOverlayViewModel()).toBeNull();

    // 2. Workbench: tap locked weapon slot (smg/dmr) & 5px gap -> hits noop, stays open!
    const wbBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-workbench')!;
    harness.emitTouchStart(wbBtn.x + wbBtn.w * 0.5, wbBtn.y + wbBtn.h * 0.5, 6);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('workbench');

    const wbBackdrop = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'panel-backdrop-workbench');
    expect(wbBackdrop).toBeDefined();
    expect(wbBackdrop!.command.type).toBe('noop');

    const rifleBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-equip-short_rifle')!;
    // Tap right beside short_rifle in locked pump_shotgun/smg area and in 5px gap
    const gapX = rifleBtn.x + rifleBtn.w + 2;
    const gapY = rifleBtn.y + rifleBtn.h * 0.5;
    expect(runtime.hud.hitTest(gapX, gapY)?.command.type).toBe('noop');
    harness.emitTouchStart(gapX, gapY, 7);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('workbench');

    const lockedWeaponX = rifleBtn.x + rifleBtn.w + 24;
    expect(runtime.hud.hitTest(lockedWeaponX, gapY)?.command.type).toBe('noop');
    harness.emitTouchStart(lockedWeaponX, gapY, 8);
    expect(runtime.session.getHideoutOverlayViewModel()?.kind).toBe('workbench');

    // 3. Raid container looting: tap scanning (unrevealed) slot & 5px gap -> hits noop, stays open!
    runtime.session.deployRaid(20260418, 'bus_alley');
    runtime.stepFrame(0.016);
    const world = runtime.session.getWorld();
    const crate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;
    harness.emitTouchStart(140, 240, 10);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 10);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 10);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + interactBtn.w * 0.5, interactBtn.y + interactBtn.h * 0.5, 11);
    expect(runtime.session.getHudViewModel().openContainerId).toBe(crate.id);

    // Immediately (0s elapsed) all slots are still scanning (unrevealed)
    const containerBackdrop = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'panel-backdrop-container');
    expect(containerBackdrop).toBeDefined();
    expect(containerBackdrop!.command.type).toBe('noop');

    // Tap first scanning cell inside right container panel -> MUST hit noop & stay open!
    const scanSlotX = containerBackdrop!.x + 30;
    const scanSlotY = containerBackdrop!.y + 56;
    expect(runtime.hud.hitTest(scanSlotX, scanSlotY)?.command.type).toBe('noop');
    harness.emitTouchStart(scanSlotX, scanSlotY, 12);
    expect(runtime.session.getHudViewModel().openContainerId).toBe(crate.id);

    // Tap blank center area (between left bag and right container) -> closes loot overlay immediately!
    harness.emitTouchStart(422, 200, 13);
    expect(runtime.session.getHudViewModel().openContainerId).toBeNull();

    runtime.dispose();
  });

  it('P0-5: allows atomic bag-to-safebox swap when both bag (6/6) and safebox (1/1) are completely full, and keeps container safebox button', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const world = runtime.session.getWorld();
    const playerRef = (world as unknown as {
      player: {
        bag: { uid: string; itemId: string; count: number }[];
        safebox: { uid: string; itemId: string; count: number }[];
        bagMaxSlots: number;
        safeboxMaxSlots: number;
      };
    }).player;

    // Fill BOTH bag (6/6) and safebox (1/1) completely (previous deadlock state!)
    playerRef.bagMaxSlots = 6;
    playerRef.safeboxMaxSlots = 1;
    playerRef.safebox = [{ uid: 'sb-nut', itemId: 'nut', count: 1 }];
    playerRef.bag = [
      { uid: 'bag-egg', itemId: 'gold_egg', count: 1 },
      { uid: 'bag-2', itemId: 'wrench', count: 1 },
      { uid: 'bag-3', itemId: 'battery', count: 1 },
      { uid: 'bag-4', itemId: 'biscuit', count: 1 },
      { uid: 'bag-5', itemId: 'ketchup', count: 1 },
      { uid: 'bag-6', itemId: 'radio', count: 1 },
    ];
    runtime.stepFrame(0.016);

    // Open bag overlay via touch
    const bagBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'slot-bag')!;
    harness.emitTouchStart(bagBtn.x + bagBtn.w * 0.5, bagBtn.y + bagBtn.h * 0.5, 1);

    // Even though safebox is 1/1 FULL and bag is 6/6 FULL, bag-slot-bag-egg MUST be clickable!
    const goldEggSlot = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'bag-slot-bag-egg');
    expect(goldEggSlot).toBeDefined();
    expect(goldEggSlot!.command).toEqual({ type: 'move_bag_to_safebox', uid: 'bag-egg' });

    // Tap gold_egg bag slot -> atomically swaps gold_egg into safebox and nut into bag!
    harness.emitTouchStart(
      goldEggSlot!.x + goldEggSlot!.w * 0.5,
      goldEggSlot!.y + goldEggSlot!.h * 0.5,
      2,
    );
    const snapAfterSwap = world.getSnapshot();
    expect(snapAfterSwap.player.safebox).toHaveLength(1);
    expect(snapAfterSwap.player.safebox[0]!.uid).toBe('bag-egg');
    expect(snapAfterSwap.player.bag).toHaveLength(6);
    expect(snapAfterSwap.player.bag.some((b) => b.uid === 'sb-nut')).toBe(true);

    // Close bag, walk to container with safebox STILL full -> btn-take-safebox MUST still appear!
    const closeBag = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag')!;
    harness.emitTouchStart(closeBag.x + closeBag.w * 0.5, closeBag.y + closeBag.h * 0.5, 3);

    const crate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;
    harness.emitTouchStart(140, 240, 10);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 10);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 10);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + interactBtn.w * 0.5, interactBtn.y + interactBtn.h * 0.5, 11);
    for (let i = 0; i < 50; i += 1) {
      runtime.stepFrame(0.03);
    }

    const takeSafeboxBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-take-safebox');
    expect(takeSafeboxBtn).toBeDefined();
    expect(takeSafeboxBtn!.h).toBeGreaterThanOrEqual(44);

    runtime.dispose();
  });

  it('P0-6: deduplicates rapid economic double-taps within 320ms window via deterministic opId and allows retry after >= 320ms', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    harness.storage.set(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        cash: 1000,
        stash: [],
        stashUpgraded: false,
        bagUpgraded: false,
        safeboxUpgraded: false,
        shotgunUnlocked: false,
        unlockedWeapons: ['short_rifle'],
        equippedWeapon: 'short_rifle',
        unlockedMods: [],
        equippedMods: { optic: false, extMag: false, silencer: false },
        armorTier: 0,
        armorDurability: 0,
        grenades: 0,
        goalClaimed: false,
        goal2Claimed: false,
        completedGoalIds: [],
        defeatedBosses: [],
        unlockedVaults: [],
        collectedTrophyIds: [],
        cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
        selectedMapId: 'bus_alley',
        settledRunIds: [],
        appliedOpIds: [],
        muted: false,
      }),
    );

    let fakeNowMs = 1000;
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      now: () => fakeNowMs,
    });

    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    const merchBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
    harness.emitTouchStart(merchBtn.x + merchBtn.w * 0.5, merchBtn.y + merchBtn.h * 0.5, 2);

    const keyOfferBtn = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-merchant-buy_office_key')!;
    expect(keyOfferBtn).toBeDefined();

    // First tap at t=1000ms -> buys 1 office_key, records wx:merchant:buy_office_key:<bucket>
    harness.emitTouchStart(keyOfferBtn.x + keyOfferBtn.w * 0.5, keyOfferBtn.y + keyOfferBtn.h * 0.5, 3);
    const cashAfterFirst = runtime.session.getProfile().cash;
    expect(cashAfterFirst).toBeLessThan(1000);
    expect(runtime.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(1);
    expect(
      runtime.session
        .getProfile()
        .appliedOpIds.some(
          (id) => id.startsWith('op_wx_') && id.endsWith('_merchant:buy_office_key'),
        ),
    ).toBe(true);

    // Accidental double-tap 50ms later (same 320ms bucket) -> MUST be deduplicated (zero extra charge)!
    fakeNowMs = 1050;
    harness.emitTouchStart(keyOfferBtn.x + keyOfferBtn.w * 0.5, keyOfferBtn.y + keyOfferBtn.h * 0.5, 4);
    expect(runtime.session.getProfile().cash).toBe(cashAfterFirst);
    expect(runtime.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(1);

    // Intentional second purchase >= 320ms later (new time bucket) -> succeeds cleanly!
    fakeNowMs = 1400;
    harness.emitTouchStart(keyOfferBtn.x + keyOfferBtn.w * 0.5, keyOfferBtn.y + keyOfferBtn.h * 0.5, 5);
    expect(runtime.session.getProfile().cash).toBeLessThan(cashAfterFirst);
    expect(runtime.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(2);

    runtime.dispose();
  });

  it('P1-1: shows 继续/回院/重开 in raid pause (and 回院 returns to hideout), while hideout pause hides 回院 & 重开', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    // Dismiss title cover -> stay in hideout
    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    // 1. Hideout pause: ONLY btn-resume (MUST NOT show btn-hideout-pause or btn-restart-pause)
    const hideoutPauseBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-pause')!;
    harness.emitTouchStart(hideoutPauseBtn.x + 22, hideoutPauseBtn.y + 22, 2);
    const hideoutPauseLayout = runtime.getLastHudLayout();
    expect(hideoutPauseLayout.hitRects.find((r) => r.id === 'btn-resume')).toBeDefined();
    expect(hideoutPauseLayout.hitRects.find((r) => r.id === 'btn-hideout-pause')).toBeUndefined();
    expect(hideoutPauseLayout.hitRects.find((r) => r.id === 'btn-restart-pause')).toBeUndefined();

    const resumeHideout = hideoutPauseLayout.hitRects.find((r) => r.id === 'btn-resume')!;
    harness.emitTouchStart(
      resumeHideout.x + resumeHideout.w * 0.5,
      resumeHideout.y + resumeHideout.h * 0.5,
      3,
    );
    expect(runtime.session.getHudViewModel().paused).toBe(false);

    // 2. Raid pause: MUST show all 3 buttons (btn-resume, btn-hideout-pause, btn-restart-pause), each >= 44px tall
    runtime.session.deployRaid(20260418, 'bus_alley');
    runtime.stepFrame(0.016);
    expect(runtime.session.getScreen()).toBe('raid');

    const raidPauseBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-pause')!;
    harness.emitTouchStart(raidPauseBtn.x + 22, raidPauseBtn.y + 22, 4);
    const raidPauseLayout = runtime.getLastHudLayout();
    const resumeRaid = raidPauseLayout.hitRects.find((r) => r.id === 'btn-resume');
    const toHideout = raidPauseLayout.hitRects.find((r) => r.id === 'btn-hideout-pause');
    const restartRaid = raidPauseLayout.hitRects.find((r) => r.id === 'btn-restart-pause');
    expect(resumeRaid).toBeDefined();
    expect(toHideout).toBeDefined();
    expect(restartRaid).toBeDefined();
    expect(toHideout!.h).toBeGreaterThanOrEqual(44);
    expect(toHideout!.command).toEqual({ type: 'enter_hideout' });

    // Tapping 回院 returns cleanly to hideout_yard and unpauses!
    harness.emitTouchStart(toHideout!.x + toHideout!.w * 0.5, toHideout!.y + toHideout!.h * 0.5, 5);
    expect(runtime.session.getScreen()).toBe('hideout');
    expect(runtime.session.getWorld().getMapId()).toBe('hideout_yard');
    expect(runtime.session.getHudViewModel().paused).toBe(false);

    runtime.dispose();
  });

  it('P1-10 & P2-4: keeps workbench/merchant panels strictly inside viewport on BOTH 667x375 & 844x390, merges maxed upgrade bar, and keeps active dual-stick HUD <= 12%', () => {
    const viewports = [
      {
        name: '667x375 compact landscape',
        width: 667,
        height: 375,
        menuRect: { left: 570, top: 10, width: 87, height: 32, right: 657, bottom: 42 },
      },
      {
        name: '844x390 standard landscape',
        width: 844,
        height: 390,
        menuRect: { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 },
      },
    ] as const;

    for (const vp of viewports) {
      const harness = createMockWxApi({
        width: vp.width,
        height: vp.height,
        menuRect: vp.menuRect,
      });
      harness.storage.set(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: 2,
          cash: 500,
          stash: [],
          stashUpgraded: false,
          bagUpgraded: true, // Maxed upgrade card to verify P2-4 single bar!
          safeboxUpgraded: false,
          shotgunUnlocked: false,
          unlockedWeapons: ['short_rifle'],
          equippedWeapon: 'short_rifle',
          unlockedMods: [],
          equippedMods: { optic: false, extMag: false, silencer: false },
          armorTier: 0,
          armorDurability: 0,
          grenades: 1,
          goalClaimed: false,
          goal2Claimed: false,
          completedGoalIds: [],
          defeatedBosses: [],
          unlockedVaults: [],
          collectedTrophyIds: [],
          cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
          selectedMapId: 'bus_alley',
          settledRunIds: [],
          appliedOpIds: [],
          muted: false,
        }),
      );

      const runtime = createWechatGameRuntime(harness.wxApi, {
        headless: true,
        initialSeed: 20260418,
      });
      const minTopY = Math.max(60, Math.ceil(vp.height * 0.155));

      const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
      harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

      // 1. Workbench bounds check + P2-4 single maxed bar check
      harness.textDraws.length = 0;
      const wbBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-workbench')!;
      harness.emitTouchStart(wbBtn.x + wbBtn.w * 0.5, wbBtn.y + wbBtn.h * 0.5, 2);

      const wbLayout = runtime.getLastHudLayout();
      const wbPanel = wbLayout.hitRects.find((r) => r.id === 'panel-backdrop-workbench')!;
      expect(wbPanel, vp.name).toBeDefined();
      expect(wbPanel.y, vp.name).toBeGreaterThanOrEqual(minTopY);
      expect(wbPanel.y + wbPanel.h, vp.name).toBeLessThanOrEqual(vp.height - 8);

      // Every workbench interactive button stays inside panel & >= 44px tall
      const rifleBtn = wbLayout.hitRects.find((r) => r.id === 'btn-equip-short_rifle')!;
      const sgCashBtn = wbLayout.hitRects.find((r) => r.id === 'btn-shotgun-cash')!;
      expect(rifleBtn.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(sgCashBtn.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(sgCashBtn.y + sgCashBtn.h, vp.name).toBeLessThanOrEqual(wbPanel.y + wbPanel.h);

      // P2-4: Only 1 maxed card (bagUpgraded=true) -> "已满" MUST be drawn exactly ONCE (not duplicated twice!)
      const maxedDraws = harness.textDraws.filter((t) => t.text === '已满');
      expect(maxedDraws.length, vp.name).toBe(1);

      // 2. Merchant bounds check
      const closeWb = wbLayout.hitRects.find((r) => r.id === 'btn-close-workbench')!;
      harness.emitTouchStart(closeWb.x + closeWb.w * 0.5, closeWb.y + closeWb.h * 0.5, 3);
      const merchBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
      harness.emitTouchStart(merchBtn.x + merchBtn.w * 0.5, merchBtn.y + merchBtn.h * 0.5, 4);

      const merchPanel = runtime
        .getLastHudLayout()
        .hitRects.find((r) => r.id === 'panel-backdrop-merchant')!;
      expect(merchPanel, vp.name).toBeDefined();
      expect(merchPanel.y, vp.name).toBeGreaterThanOrEqual(minTopY);
      expect(merchPanel.y + merchPanel.h, vp.name).toBeLessThanOrEqual(vp.height - 8);

      // 3. Raid active dual floating joysticks HUD union area <= 12% & zero text in top 15%
      runtime.session.deployRaid(20260418, 'bus_alley');
      runtime.stepFrame(0.016);
      harness.textDraws.length = 0;

      harness.emitTouchStart(120, 230, 51);
      harness.emitTouchMove(150, 230, 51);
      harness.emitTouchStart(vp.width - 180, 230, 52);
      harness.emitTouchMove(vp.width - 150, 230, 52);
      runtime.stepFrame(0.016);

      const raidActive = runtime.getLastHudLayout();
      expect(raidActive.activeSticksIncluded, vp.name).toBe(2);
      expect(raidActive.hudAreaRatio, vp.name).toBeLessThanOrEqual(0.12);
      expect(harness.textDraws.filter((t) => t.y < vp.height * 0.15), vp.name).toEqual([]);

      harness.emitTouchEnd(150, 230, 51);
      harness.emitTouchEnd(vp.width - 150, 230, 52);
      runtime.dispose();
    }
  });

  it('P1-11: resets active dual joysticks & disables aimGuide when opening minimap/bag, and refreshes minimap signature when Boss moves', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');

    // Engage BOTH left movement stick and right firing stick
    harness.emitTouchStart(140, 240, 21);
    harness.emitTouchMove(180, 240, 21);
    harness.emitTouchStart(600, 240, 22);
    harness.emitTouchMove(630, 240, 22);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[0]?.[1].moveX).toBeGreaterThan(0.8);
    expect(stepSpy.mock.calls[0]?.[1].firing).toBe(true);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(true, expect.anything());

    // Tap top-right map icon while holding both sticks -> resets sticks & turns off aimGuide immediately!
    const mapBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-map')!;
    harness.emitTouchStart(mapBtn.x + mapBtn.w * 0.5, mapBtn.y + mapBtn.h * 0.5, 23);
    expect(runtime.isMinimapOpen()).toBe(true);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(false, undefined);

    runtime.stepFrame(0.016);
    const inputWhileMinimapOpen = stepSpy.mock.calls[1]?.[1];
    expect(inputWhileMinimapOpen?.moveX).toBe(0);
    expect(inputWhileMinimapOpen?.moveZ).toBe(0);
    expect(inputWhileMinimapOpen?.firing).toBe(false);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(false, undefined);

    // Verify minimap dirty-signature updates when an alive Boss moves (no frozen red dot!)
    const baseMinimapVm = runtime.session.getMinimapViewModel()!;
    expect(baseMinimapVm).not.toBeNull();
    const hudVm = runtime.session.getHudViewModel();
    const idleStick = { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 38 };
    const bossMovedA = {
      ...baseMinimapVm,
      bosses: [{ x: 4.0, z: 2.0, name: '保安队长', alive: true }],
    };
    const bossMovedB = {
      ...baseMinimapVm,
      bosses: [{ x: 6.5, z: 3.5, name: '保安队长', alive: true }],
    };
    const drawBase = {
      hud: hudVm,
      loot: null,
      hideout: null,
      settlement: null,
      muted: false,
      bagOnly: false,
      moveStick: idleStick,
      aimStick: idleStick,
      critFlash: null,
    };
    expect(runtime.hud.render({ ...drawBase, minimap: bossMovedA }, true)).toBe(true);
    expect(runtime.hud.render({ ...drawBase, minimap: bossMovedA }, false)).toBe(false);
    // Boss moves while player stays completely still -> MUST invalidate signature & redraw!
    expect(runtime.hud.render({ ...drawBase, minimap: bossMovedB }, false)).toBe(true);

    // Close minimap -> hold sticks again -> open bag -> MUST reset sticks too!
    const closeMap = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-minimap')!;
    harness.emitTouchStart(closeMap.x + closeMap.w * 0.5, closeMap.y + closeMap.h * 0.5, 24);
    harness.emitTouchStart(140, 240, 25);
    harness.emitTouchMove(180, 240, 25);
    harness.emitTouchStart(600, 240, 26);
    harness.emitTouchMove(630, 240, 26);
    runtime.stepFrame(0.016);

    const bagBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'slot-bag')!;
    harness.emitTouchStart(bagBtn.x + bagBtn.w * 0.5, bagBtn.y + bagBtn.h * 0.5, 27);
    runtime.stepFrame(0.016);
    const inputWhileBagOpen = stepSpy.mock.calls[stepSpy.mock.calls.length - 1]?.[1];
    expect(inputWhileBagOpen?.moveX).toBe(0);
    expect(inputWhileBagOpen?.firing).toBe(false);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(false, undefined);

    runtime.dispose();
  });

  it('P1-9 & P2-6: renders defeat floorCashText + overflowCashText alongside totalValueText and displays all defeated boss names', () => {
    const harness = createMockWxApi({ width: 667, height: 375 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
    });

    const hudVm = { ...runtime.session.getHudViewModel(), screen: 'settlement' as const };
    const idleStick = { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 33 };

    harness.textDraws.length = 0;
    runtime.hud.render(
      {
        hud: hudVm,
        loot: null,
        hideout: null,
        settlement: {
          title: '行动受挫',
          extracted: false,
          totalValueNumber: 880,
          totalValueText: '$880',
          floorCashText: '$50',
          overflowCashText: '$120',
          items: [],
          safeboxItems: [
            { itemId: 'gold_egg', name: '金鹅蛋', countText: null, isGold: true, value: 880 },
          ],
          highlightGoldItem: { itemId: 'gold_egg', name: '金鹅蛋', valueText: '$880' },
          bossesDefeatedNames: ['保安队长', '港务铁甲'],
          readOnlyNotice: null,
          primaryActionLabel: '回院',
          secondaryActionLabel: '重来',
        },
        muted: false,
        bagOnly: false,
        moveStick: idleStick,
        aimStick: idleStick,
        critFlash: null,
      },
      true,
    );

    const renderedTexts = harness.textDraws.map((t) => t.text);
    // P1-9: totalValueText, floorCashText, and overflowCashText are ALL visibly rendered!
    expect(renderedTexts).toContain('$880');
    expect(renderedTexts.some((t) => t.includes('$50'))).toBe(true);
    expect(renderedTexts.some((t) => t.includes('$120'))).toBe(true);
    // P2-6: ALL bossesDefeatedNames rendered (not truncated to [0])
    expect(renderedTexts.some((t) => t.includes('保安队长') && t.includes('港务铁甲'))).toBe(true);

    // Settlement card stays inside 667x375 viewport bounds
    const settleCard = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'panel-backdrop-settlement')!;
    expect(settleCard).toBeDefined();
    expect(settleCard.y).toBeGreaterThanOrEqual(60);
    expect(settleCard.y + settleCard.h).toBeLessThanOrEqual(375 - 8);

    runtime.dispose();
  });

  it('P2-5 / P2-7 / P2-8: handles wx.onWindowResize, arms pre-aim cancel at >= 0.20, renders explosion "爆!" and tracks world-anchored damage floats', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    // 1. P2-5: wx.onWindowResize calls renderer.resize and hud.resize cleanly
    harness.emitWindowResize(667, 375);
    expect(spyRenderer.resizeSpy).toHaveBeenCalledWith(667, 375, 2);
    expect(runtime.getLastHudLayout().width).toBe(667);
    expect(runtime.getLastHudLayout().height).toBe(375);

    // Resize back to 844x390 for crisp stick threshold math (radius = 38)
    harness.emitWindowResize(844, 390);
    expect(runtime.getLastHudLayout().width).toBe(844);

    // 2. P2-7: Pull right stick into pre-aim zone 0.22 (>= 0.20, < 0.28) then slide back < 0.14 -> gray cancel state!
    const stepSpy = vi.spyOn(runtime.session, 'step');
    harness.emitTouchStart(600, 220, 41);
    harness.emitTouchMove(608.5, 220, 41); // 8.5 / 38 = 0.2237 (in [0.20, 0.28)) -> pre-aim without firing
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[0]?.[1].firing).toBe(false);

    harness.textDraws.length = 0;
    harness.emitTouchMove(602, 220, 41); // 2 / 38 = 0.052 < 0.14 -> enters gray cancel state!
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[1]?.[1].firing).toBe(false);
    expect(spyRenderer.setAimGuideSpy).toHaveBeenLastCalledWith(
      true,
      expect.objectContaining({ cancelled: true }),
    );
    expect(harness.textDraws.some((t) => t.text === '取消')).toBe(true);

    // Releasing from pre-aim cancel MUST NOT tap-fire!
    harness.emitTouchEnd(602, 220, 41);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls[2]?.[1].firing).toBe(false);

    // 3. P2-8: Explosion event spawns "爆!" and world-anchored floats follow camera projection across frames!
    let camOffsetX = 0;
    spyRenderer.worldToScreen = (wx: number, _wy: number, _wz: number) => ({
      x: 360 + wx * 10 + camOffsetX,
      y: 200,
      visible: true,
    });

    const origStep = runtime.session.step.bind(runtime.session);
    stepSpy.mockImplementationOnce((dt, input) => {
      const base = origStep(dt, input);
      return base.concat([
        { type: 'barrel_exploded', barrelId: 'b1', x: 5, z: 3, radius: 4.2 },
      ]);
    });

    harness.textDraws.length = 0;
    runtime.stepFrame(0.016);
    const boomFrame1 = harness.textDraws.find((t) => t.text === '爆!');
    expect(boomFrame1).toBeDefined();
    const x1 = boomFrame1!.x;

    // Camera pans horizontally by +60px next frame -> "爆!" world-anchored float moves with worldToScreen!
    camOffsetX = 60;
    harness.textDraws.length = 0;
    runtime.stepFrame(0.016);
    const boomFrame2 = harness.textDraws.find((t) => t.text === '爆!');
    expect(boomFrame2).toBeDefined();
    expect(boomFrame2!.x).toBeGreaterThan(x1 + 40);

    runtime.dispose();
  });

  it('Iter5-C: renders upgraded Mirror (4 feathers + 5 helmets + 8-slot trophy wall) inside 667x375 & 844x390 bounds, blocks locked clicks via noop, and switches unlocked achievement cosmetics', () => {
    const viewports = [
      {
        name: '667x375 compact landscape',
        width: 667,
        height: 375,
        menuRect: { left: 570, top: 10, width: 87, height: 32, right: 657, bottom: 42 },
      },
      {
        name: '844x390 standard landscape',
        width: 844,
        height: 390,
        menuRect: { left: 745, top: 8, width: 87, height: 32, right: 832, bottom: 40 },
      },
    ] as const;

    for (const vp of viewports) {
      // 1. Fresh profile: achievement cosmetics locked (gold_plume / boss_crown / nvg) & 0/8 trophies
      const lockedHarness = createMockWxApi({
        width: vp.width,
        height: vp.height,
        menuRect: vp.menuRect,
      });
      const lockedRuntime = createWechatGameRuntime(lockedHarness.wxApi, {
        headless: true,
        initialSeed: 20260418,
      });
      const minTopY = Math.max(60, Math.ceil(vp.height * 0.16));

      const enterBtn = lockedRuntime
        .getLastHudLayout()
        .hitRects.find((r) => r.id === 'btn-enter-title')!;
      lockedHarness.emitTouchStart(
        enterBtn.x + enterBtn.w * 0.5,
        enterBtn.y + enterBtn.h * 0.5,
        1,
      );

      lockedHarness.textDraws.length = 0;
      const mirrorBtn = lockedRuntime
        .getLastHudLayout()
        .hitRects.find((r) => r.id === 'hideout-mirror')!;
      lockedHarness.emitTouchStart(
        mirrorBtn.x + mirrorBtn.w * 0.5,
        mirrorBtn.y + mirrorBtn.h * 0.5,
        2,
      );

      const mirrorLayout = lockedRuntime.getLastHudLayout();
      const backdrop = mirrorLayout.hitRects.find((r) => r.id === 'panel-backdrop-mirror')!;
      expect(backdrop, vp.name).toBeDefined();
      expect(backdrop.y, vp.name).toBeGreaterThanOrEqual(minTopY);
      expect(backdrop.y + backdrop.h, vp.name).toBeLessThanOrEqual(vp.height - 8);

      // Base 3 feathers & 3 helmets registered with >= 44px height
      const snowBtn = mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-feather-snow')!;
      const steelBtn = mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-helmet-steel')!;
      expect(snowBtn, vp.name).toBeDefined();
      expect(steelBtn, vp.name).toBeDefined();
      expect(snowBtn.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(steelBtn.h, vp.name).toBeGreaterThanOrEqual(44);

      // Achievement cosmetics MUST NOT register click commands while locked
      expect(
        mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-feather-gold_plume'),
        vp.name,
      ).toBeUndefined();
      expect(
        mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-helmet-boss_crown'),
        vp.name,
      ).toBeUndefined();
      expect(
        mirrorLayout.hitRects.find((r) => r.id === 'btn-cosmetic-helmet-nvg'),
        vp.name,
      ).toBeUndefined();

      // Tapping locked gold_plume (rightmost feather slot) hits noop backdrop & NEVER closes mirror!
      const lockedFeatherX = backdrop.x + backdrop.w - 30;
      const lockedFeatherY = snowBtn.y + snowBtn.h * 0.5;
      expect(lockedRuntime.hud.hitTest(lockedFeatherX, lockedFeatherY)?.command.type, vp.name).toBe(
        'noop',
      );
      lockedHarness.emitTouchStart(lockedFeatherX, lockedFeatherY, 3);
      expect(lockedRuntime.session.getHideoutOverlayViewModel()?.kind, vp.name).toBe('mirror');
      expect(lockedRuntime.session.getProfile().cosmetic.featherColor, vp.name).toBe('snow');

      // Tapping locked nvg (rightmost helmet slot) also hits noop & keeps mirror open!
      const lockedHelmetX = backdrop.x + backdrop.w - 28;
      const lockedHelmetY = steelBtn.y + steelBtn.h * 0.5;
      expect(lockedRuntime.hud.hitTest(lockedHelmetX, lockedHelmetY)?.command.type, vp.name).toBe(
        'noop',
      );
      lockedHarness.emitTouchStart(lockedHelmetX, lockedHelmetY, 4);
      expect(lockedRuntime.session.getHideoutOverlayViewModel()?.kind, vp.name).toBe('mirror');
      expect(lockedRuntime.session.getProfile().cosmetic.helmetStyle, vp.name).toBe('steel');

      // Trophy wall header + counter + labels rendered cleanly inside viewport
      const texts = lockedHarness.textDraws.map((t) => t.text);
      expect(texts, vp.name).toContain('藏品墙');
      expect(texts, vp.name).toContain('0/8');
      expect(texts, vp.name).toContain('金鹅蛋');
      expect(texts, vp.name).toContain('保安队长');
      expect(texts, vp.name).toContain('雪岭猎手');

      lockedRuntime.dispose();

      // 2. Unlocked achievement profile: gold_plume / boss_crown / nvg clickable & trophy wall shows 8/8
      const unlockedHarness = createMockWxApi({
        width: vp.width,
        height: vp.height,
        menuRect: vp.menuRect,
      });
      unlockedHarness.storage.set(
        PROFILE_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: 2,
          cash: 500,
          stash: [],
          stashUpgraded: false,
          bagUpgraded: false,
          safeboxUpgraded: false,
          shotgunUnlocked: false,
          unlockedWeapons: ['short_rifle'],
          equippedWeapon: 'short_rifle',
          unlockedMods: [],
          equippedMods: { optic: false, extMag: false, silencer: false },
          armorTier: 0,
          armorDurability: 0,
          grenades: 1,
          goalClaimed: false,
          goal2Claimed: false,
          completedGoalIds: [],
          defeatedBosses: [
            'captain_goose',
            'harbor_juggernaut',
            'desert_bandit',
            'snow_sniper',
          ],
          unlockedVaults: ['bus_alley', 'freight_yard'],
          collectedTrophyIds: [
            'gold_egg',
            'gpu_card',
            'office_key',
            'port_key',
            'captain_goose',
            'harbor_juggernaut',
            'desert_bandit',
            'snow_sniper',
          ],
          cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
          selectedMapId: 'bus_alley',
          settledRunIds: [],
          appliedOpIds: [],
          muted: false,
        }),
      );

      const unlockedRuntime = createWechatGameRuntime(unlockedHarness.wxApi, {
        headless: true,
        initialSeed: 20260418,
      });
      const enterBtn2 = unlockedRuntime
        .getLastHudLayout()
        .hitRects.find((r) => r.id === 'btn-enter-title')!;
      unlockedHarness.emitTouchStart(
        enterBtn2.x + enterBtn2.w * 0.5,
        enterBtn2.y + enterBtn2.h * 0.5,
        1,
      );

      unlockedHarness.textDraws.length = 0;
      const mirrorBtn2 = unlockedRuntime
        .getLastHudLayout()
        .hitRects.find((r) => r.id === 'hideout-mirror')!;
      unlockedHarness.emitTouchStart(
        mirrorBtn2.x + mirrorBtn2.w * 0.5,
        mirrorBtn2.y + mirrorBtn2.h * 0.5,
        2,
      );

      const unlockedLayout = unlockedRuntime.getLastHudLayout();
      const goldPlumeBtn = unlockedLayout.hitRects.find(
        (r) => r.id === 'btn-cosmetic-feather-gold_plume',
      );
      const bossCrownBtn = unlockedLayout.hitRects.find(
        (r) => r.id === 'btn-cosmetic-helmet-boss_crown',
      );
      const nvgBtn = unlockedLayout.hitRects.find((r) => r.id === 'btn-cosmetic-helmet-nvg');

      expect(goldPlumeBtn, vp.name).toBeDefined();
      expect(bossCrownBtn, vp.name).toBeDefined();
      expect(nvgBtn, vp.name).toBeDefined();
      expect(goldPlumeBtn!.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(nvgBtn!.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(unlockedHarness.textDraws.some((t) => t.text === '8/8'), vp.name).toBe(true);

      unlockedHarness.emitTouchStart(
        goldPlumeBtn!.x + goldPlumeBtn!.w * 0.5,
        goldPlumeBtn!.y + goldPlumeBtn!.h * 0.5,
        3,
      );
      unlockedHarness.emitTouchStart(
        nvgBtn!.x + nvgBtn!.w * 0.5,
        nvgBtn!.y + nvgBtn!.h * 0.5,
        4,
      );
      expect(unlockedRuntime.session.getProfile().cosmetic, vp.name).toEqual({
        featherColor: 'gold_plume',
        helmetStyle: 'nvg',
      });

      unlockedRuntime.dispose();
    }
  });

  it('R-P0-1 & Iter5-C: adapts zero-DOM createMusicTrack via wx.createInnerAudioContext and cold-starts cleanly without loading 2D goose-emblem.png', () => {
    const g = globalThis as Record<string, unknown>;
    expect(g['document']).toBeUndefined();
    expect(g['window']).toBeUndefined();

    // 1. Without createInnerAudioContext -> gracefully returns null
    const baseHarness = createMockWxApi();
    const audioNoMedia = createWxAudioPlatform(baseHarness.wxApi);
    expect(audioNoMedia.createMusicTrack('assets/bgm-hideout.mp3')).toBeNull();

    // 2. With wx.createInnerAudioContext -> full zero-DOM lifecycle
    const createdTracks: Array<{
      ctx: WxInnerAudioContext;
      playSpy: ReturnType<typeof vi.fn>;
      pauseSpy: ReturnType<typeof vi.fn>;
      stopSpy: ReturnType<typeof vi.fn>;
      destroySpy: ReturnType<typeof vi.fn>;
    }> = [];
    const createdImages: WxImageLike[] = [];

    const harness = createMockWxApi({ width: 844, height: 390 });
    harness.wxApi.createInnerAudioContext = () => {
      const playSpy = vi.fn();
      const pauseSpy = vi.fn();
      const stopSpy = vi.fn();
      const destroySpy = vi.fn();
      const ctx: WxInnerAudioContext = {
        src: '',
        loop: false,
        volume: 1,
        play: playSpy,
        pause: pauseSpy,
        stop: stopSpy,
        destroy: destroySpy,
        onError: () => {},
      };
      createdTracks.push({ ctx, playSpy, pauseSpy, stopSpy, destroySpy });
      return ctx;
    };
    harness.wxApi.createImage = () => {
      const img: WxImageLike = { src: '', width: 84, height: 84 };
      createdImages.push(img);
      return img;
    };

    const audioPlatform = createWxAudioPlatform(harness.wxApi);
    const track = audioPlatform.createMusicTrack('assets/bgm-hideout.mp3');
    expect(track).not.toBeNull();
    expect(createdTracks).toHaveLength(1);
    expect(createdTracks[0]!.ctx.src).toBe('assets/bgm-hideout.mp3');

    track!.setLoop(true);
    track!.setVolume(0.35);
    track!.play();
    track!.pause();
    track!.stop();
    track!.dispose();

    expect(createdTracks[0]!.ctx.loop).toBe(true);
    expect(createdTracks[0]!.ctx.volume).toBeCloseTo(0.35, 3);
    expect(createdTracks[0]!.playSpy).toHaveBeenCalledTimes(1);
    expect(createdTracks[0]!.pauseSpy).toHaveBeenCalledTimes(1);
    expect(createdTracks[0]!.stopSpy).toHaveBeenCalledTimes(2);
    expect(createdTracks[0]!.destroySpy).toHaveBeenCalledTimes(1);

    // 3. Cold-start runtime MUST NOT load removed 2D goose-emblem.png; title & CTA stay cleanly in lower-center
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });
    expect(spyRenderer.renderSpy).toHaveBeenCalledTimes(1);
    expect(createdImages).toHaveLength(0);

    const layout = runtime.getLastHudLayout();
    const titleDraw = harness.textDraws.find((t) => t.text === '大鹅摸金');
    const enterBtn = layout.hitRects.find((r) => r.id === 'btn-enter-title')!;
    expect(titleDraw).toBeDefined();
    expect(titleDraw!.y).toBeGreaterThanOrEqual(layout.height * 0.62);
    expect(enterBtn.y).toBeGreaterThanOrEqual(layout.height * 0.72);
    expect(layout.hudAreaRatio).toBeLessThanOrEqual(0.12);

    // Top 15% strictly zero text
    const top15Y = layout.height * 0.15;
    expect(harness.textDraws.filter((t) => t.y < top15Y)).toEqual([]);

    runtime.dispose();
  });

  it('Wave4 (R-P1-1 / R-P1-2 / R-P1-4): draws vector action icons with full-ammo dim alpha (0.35), explicit $0 balance in merchant/workbench, active-only hideout border, and one-tap loot "全收"', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialSeed: 20260418,
    });

    // 1. Dismiss title cover -> in hideout with cash = 0
    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.strokeDraws.length = 0;
    harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    // With no hideout panel open, bottom hideout bar MUST NOT draw misleading orange active border (#F0B642)
    expect(
      harness.strokeDraws.some((s) => s.strokeStyle.toUpperCase() === '#F0B642'),
    ).toBe(false);

    // 2. Open Merchant with cash = 0 -> MUST explicitly render "$0" in header & light up orange active border
    harness.textDraws.length = 0;
    harness.strokeDraws.length = 0;
    const merchBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
    harness.emitTouchStart(merchBtn.x + merchBtn.w * 0.5, merchBtn.y + merchBtn.h * 0.5, 2);
    expect(harness.textDraws.some((t) => t.text === '$0')).toBe(true);
    expect(
      harness.strokeDraws.some((s) => s.strokeStyle.toUpperCase() === '#F0B642'),
    ).toBe(true);

    // 3. Open Workbench with cash = 0 -> MUST explicitly render "$0" in header
    const closeMerch = runtime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-close-merchant')!;
    harness.emitTouchStart(closeMerch.x + closeMerch.w * 0.5, closeMerch.y + closeMerch.h * 0.5, 3);

    harness.textDraws.length = 0;
    const wbBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-workbench')!;
    harness.emitTouchStart(wbBtn.x + wbBtn.w * 0.5, wbBtn.y + wbBtn.h * 0.5, 4);
    expect(harness.textDraws.some((t) => t.text === '$0')).toBe(true);

    // 4. Deploy raid -> verify vector icons (NO raw CJK "换"/"滚") & full-ammo reload dim state (alpha = 0.35)
    harness.textDraws.length = 0;
    harness.arcDraws.length = 0;
    runtime.session.deployRaid(20260418, 'bus_alley');
    runtime.stepFrame(0.016);

    const raidTexts = harness.textDraws.map((t) => t.text);
    expect(raidTexts).not.toContain('换');
    expect(raidTexts).not.toContain('滚');
    expect(raidTexts).not.toContain('雷');

    const reloadBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-reload')!;
    const reloadCx = reloadBtn.x + reloadBtn.w * 0.5;
    const reloadCy = reloadBtn.y + reloadBtn.h * 0.5;
    const fullAmmoArcs = harness.arcDraws.filter(
      (a) => Math.abs(a.x - reloadCx) < 1 && Math.abs(a.y - reloadCy) < 1,
    );
    expect(fullAmmoArcs.length).toBeGreaterThanOrEqual(3); // outer circle + 2 cyclic vector arcs
    expect(fullAmmoArcs.every((a) => Math.abs(a.globalAlpha - 0.35) < 0.01)).toBe(true);

    // Fire a shot to consume ammo -> reload button MUST brighten back to alpha = 1
    harness.emitTouchStart(620, 220, 10);
    harness.emitTouchMove(655, 220, 10);
    for (let i = 0; i < 4; i += 1) {
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(655, 220, 10);
    harness.arcDraws.length = 0;
    runtime.stepFrame(0.016);

    // Force a redraw via HUD signature or direct render check
    const snapNow = runtime.session.getWorld().getSnapshot();
    expect(snapNow.player.ammo).toBeLessThan(snapNow.player.maxAmmo);
    harness.arcDraws.length = 0;
    runtime.hud.render(
      {
        hud: runtime.session.getHudViewModel(),
        loot: null,
        hideout: null,
        settlement: null,
        muted: false,
        bagOnly: false,
        moveStick: { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 38 },
        aimStick: { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 38 },
        critFlash: null,
      },
      true,
    );
    const spentAmmoArcs = harness.arcDraws.filter(
      (a) => Math.abs(a.x - reloadCx) < 1 && Math.abs(a.y - reloadCy) < 1,
    );
    expect(spentAmmoArcs.length).toBeGreaterThanOrEqual(3);
    expect(spentAmmoArcs.every((a) => Math.abs(a.globalAlpha - 1) < 0.01)).toBe(true);

    // 5. Walk to nearest container -> open -> reveal all -> tap "全收" (btn-take-all >= 44px wide)
    const world = runtime.session.getWorld();
    const crate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;
    harness.emitTouchStart(140, 240, 20);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 20);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 20);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + interactBtn.w * 0.5, interactBtn.y + interactBtn.h * 0.5, 21);

    // Advance enough frames so multiple slots reveal
    for (let i = 0; i < 80; i += 1) {
      runtime.stepFrame(0.03);
    }

    harness.textDraws.length = 0;
    runtime.stepFrame(0.016);
    const lootVmBefore = runtime.session.getLootOverlayViewModel(false)!;
    const revealedCountBefore = lootVmBefore.containerSlots.filter((s) => !s.taken && s.revealed).length;
    expect(revealedCountBefore).toBeGreaterThanOrEqual(1);

    const takeAllBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-take-all');
    expect(takeAllBtn).toBeDefined();
    expect(takeAllBtn!.w).toBeGreaterThanOrEqual(44);
    expect(takeAllBtn!.h).toBeGreaterThanOrEqual(44);
    expect(takeAllBtn!.command).toEqual({ type: 'take_all_loot' });

    const bagCountBefore = world.getSnapshot().player.bag.length;
    const cashBefore = world.getSnapshot().player.cashCarried;
    harness.emitTouchStart(
      takeAllBtn!.x + takeAllBtn!.w * 0.5,
      takeAllBtn!.y + takeAllBtn!.h * 0.5,
      22,
    );

    const lootVmAfter = runtime.session.getLootOverlayViewModel(false)!;
    const revealedRemaining = lootVmAfter.containerSlots.filter((s) => !s.taken && s.revealed).length;
    expect(revealedRemaining).toBe(0);
    const gainedBagOrCash =
      world.getSnapshot().player.bag.length > bagCountBefore ||
      world.getSnapshot().player.cashCarried > cashBefore;
    expect(gainedBagOrCash).toBe(true);

    runtime.dispose();
  });

  it('P1-01: rolling 320ms opId deduplicates 1ms cross-bucket taps (959ms vs 960ms) and avoids cold-restart t=0 collisions', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    harness.storage.set(
      PROFILE_STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 2,
        cash: 1000,
        stash: [],
        stashUpgraded: false,
        bagUpgraded: false,
        safeboxUpgraded: false,
        shotgunUnlocked: false,
        unlockedWeapons: ['short_rifle'],
        equippedWeapon: 'short_rifle',
        unlockedMods: [],
        equippedMods: { optic: false, extMag: false, silencer: false },
        armorTier: 0,
        armorDurability: 0,
        grenades: 0,
        goalClaimed: false,
        goal2Claimed: false,
        completedGoalIds: [],
        defeatedBosses: [],
        unlockedVaults: [],
        collectedTrophyIds: [],
        cosmetic: { featherColor: 'snow', helmetStyle: 'steel' },
        selectedMapId: 'bus_alley',
        settledRunIds: [],
        appliedOpIds: [],
        nextRunSeq: 1,
        revision: 0,
        pendingRaidCarry: null,
        muted: false,
      }),
    );

    let fakeNowMs = 0;
    const runtime1 = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      now: () => fakeNowMs,
      nowWallMs: () => 1_733_200_000_000,
    });

    const enter1 = runtime1.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enter1.x + enter1.w * 0.5, enter1.y + enter1.h * 0.5, 1);
    const merch1 = runtime1.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
    harness.emitTouchStart(merch1.x + merch1.w * 0.5, merch1.y + merch1.h * 0.5, 2);

    const keyBtn1 = runtime1
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-merchant-buy_office_key')!;
    expect(keyBtn1).toBeDefined();

    // 1. Purchase at t = 0ms in Launch 1 -> succeeds
    fakeNowMs = 0;
    harness.emitTouchStart(keyBtn1.x + keyBtn1.w * 0.5, keyBtn1.y + keyBtn1.h * 0.5, 3);
    const cashAfterLaunch1Zero = runtime1.session.getProfile().cash;
    expect(cashAfterLaunch1Zero).toBe(820);
    expect(runtime1.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(1);

    // 2. Cross-bucket 1ms double tap: 959ms (bucket 2) and 960ms (bucket 3) MUST share exact same opId and charge ONCE!
    fakeNowMs = 959;
    harness.emitTouchStart(keyBtn1.x + keyBtn1.w * 0.5, keyBtn1.y + keyBtn1.h * 0.5, 4);
    const cashAfter959 = runtime1.session.getProfile().cash;
    const opIdsAfter959 = [...runtime1.session.getProfile().appliedOpIds];
    expect(cashAfter959).toBe(640);
    expect(runtime1.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(2);

    fakeNowMs = 960;
    harness.emitTouchStart(keyBtn1.x + keyBtn1.w * 0.5, keyBtn1.y + keyBtn1.h * 0.5, 5);
    expect(runtime1.session.getProfile().cash).toBe(cashAfter959);
    expect(runtime1.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(2);
    expect(runtime1.session.getProfile().appliedOpIds).toEqual(opIdsAfter959);

    // Intentional purchase at 959 + 320 = 1279ms -> new opId, charges once more
    fakeNowMs = 1279;
    harness.emitTouchStart(keyBtn1.x + keyBtn1.w * 0.5, keyBtn1.y + keyBtn1.h * 0.5, 6);
    expect(runtime1.session.getProfile().cash).toBe(460);
    expect(runtime1.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(3);

    runtime1.dispose();

    // 3. Cold restart with relative clock resetting to t = 0ms -> MUST issue fresh opId (no collision with Launch 1 t=0)!
    fakeNowMs = 0;
    const runtime2 = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      now: () => fakeNowMs,
      nowWallMs: () => 1_733_200_000_000,
    });

    const enter2 = runtime2.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    harness.emitTouchStart(enter2.x + enter2.w * 0.5, enter2.y + enter2.h * 0.5, 11);
    const merch2 = runtime2.getLastHudLayout().hitRects.find((r) => r.id === 'hideout-merchant')!;
    harness.emitTouchStart(merch2.x + merch2.w * 0.5, merch2.y + merch2.h * 0.5, 12);

    const keyBtn2 = runtime2
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-merchant-buy_office_key')!;
    harness.emitTouchStart(keyBtn2.x + keyBtn2.w * 0.5, keyBtn2.y + keyBtn2.h * 0.5, 13);

    expect(runtime2.session.getProfile().cash).toBe(280);
    expect(runtime2.session.getProfile().stash.filter((s) => s.itemId === 'office_key')).toHaveLength(4);

    runtime2.dispose();
  });

  it('P1-06: btn-take-all & btn-close-loot hitRects satisfy >= 44x44 with zero overlap, and trophy wall renders > 8 entries dynamically', () => {
    const harness = createMockWxApi({ width: 667, height: 375 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const world = runtime.session.getWorld();
    const crate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;

    // Walk to nearest crate and open it
    harness.emitTouchStart(140, 240, 1);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 1);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 1);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + interactBtn.w * 0.5, interactBtn.y + interactBtn.h * 0.5, 2);
    for (let i = 0; i < 50; i += 1) {
      runtime.stepFrame(0.03);
    }

    const lootLayout = runtime.getLastHudLayout();
    const takeAllBtn = lootLayout.hitRects.find((r) => r.id === 'btn-take-all');
    const closeLootBtn = lootLayout.hitRects.find((r) => r.id === 'btn-close-loot');
    const lootSlots = lootLayout.hitRects.filter((r) => r.id.startsWith('loot-slot-'));

    expect(takeAllBtn).toBeDefined();
    expect(takeAllBtn!.w).toBeGreaterThanOrEqual(44);
    expect(takeAllBtn!.h).toBeGreaterThanOrEqual(44);
    expect(closeLootBtn).toBeDefined();
    expect(closeLootBtn!.w).toBeGreaterThanOrEqual(44);
    expect(closeLootBtn!.h).toBeGreaterThanOrEqual(44);

    // Zero overlap between btn-take-all and btn-close-loot or any revealed loot slot
    expect(
      rectsOverlap(takeAllBtn!, {
        left: closeLootBtn!.x,
        top: closeLootBtn!.y,
        right: closeLootBtn!.x + closeLootBtn!.w,
        bottom: closeLootBtn!.y + closeLootBtn!.h,
      }),
    ).toBe(false);
    for (const slot of lootSlots) {
      expect(
        rectsOverlap(takeAllBtn!, {
          left: slot.x,
          top: slot.y,
          right: slot.x + slot.w,
          bottom: slot.y + slot.h,
        }),
      ).toBe(false);
    }

    // Dynamic trophy wall: rendering > 8 trophies MUST draw all entries without truncating at 8
    runtime.session.enterHideout();
    runtime.session.dismissTitleCover();
    runtime.session.openHideoutStation('mirror');
    const baseHideoutVm = runtime.session.getHideoutOverlayViewModel()!;
    const expandedTrophies = [
      ...baseHideoutVm.trophies,
      { id: baseHideoutVm.trophies[0]!.id, kind: 'loot' as const, label: '九号杯', collected: true, itemId: 'gold_egg' as const },
      { id: baseHideoutVm.trophies[1]!.id, kind: 'boss' as const, label: '十号徽', collected: true },
    ];
    harness.textDraws.length = 0;
    runtime.hud.render(
      {
        hud: runtime.session.getHudViewModel(),
        loot: null,
        hideout: {
          ...baseHideoutVm,
          trophies: expandedTrophies,
          trophyCountText: `${expandedTrophies.length}/${expandedTrophies.length}`,
        },
        settlement: null,
        muted: false,
        bagOnly: false,
        moveStick: { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 33 },
        aimStick: { active: false, originX: 0, originY: 0, knobX: 0, knobY: 0, radius: 33 },
        critFlash: null,
      },
      true,
    );
    expect(harness.textDraws.some((t) => t.text === '九号杯')).toBe(true);
    expect(harness.textDraws.some((t) => t.text === '十号徽')).toBe(true);

    runtime.dispose();
  });

  it('P1-05: ignores remaining touches in the same batch after overlay transition and force-resets sticks on empty-touches touchcancel', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const stepSpy = vi.spyOn(runtime.session, 'step');

    // 1. Same-batch multi-touch: Touch 1 opens bag overlay, Touch 2 in same changedTouches batch
    //    hits center blank area (would immediately close overlay) or left stick -> MUST be ignored!
    const bagBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'slot-bag')!;
    const t1 = { identifier: 501, clientX: bagBtn.x + bagBtn.w * 0.5, clientY: bagBtn.y + bagBtn.h * 0.5 };
    const t2 = { identifier: 502, clientX: 422, clientY: 220 }; // blank center area
    harness.emitRawTouchStart({ touches: [t1, t2], changedTouches: [t1, t2] });

    // Bag overlay MUST stay open (t2 ignored due to overlayGeneration increment!)
    expect(runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag')).toBeDefined();

    // 2. Same-batch close + stick leak test: Touch 1 closes bag via close button,
    //    Touch 2 in same batch touches left-half virtual stick zone -> MUST NOT activate move stick!
    const closeBagBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag')!;
    const t3 = {
      identifier: 503,
      clientX: closeBagBtn.x + closeBagBtn.w * 0.5,
      clientY: closeBagBtn.y + closeBagBtn.h * 0.5,
    };
    const t4 = { identifier: 504, clientX: 140, clientY: 240 };
    harness.emitRawTouchStart({ touches: [t3, t4], changedTouches: [t3, t4] });
    expect(runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-bag')).toBeUndefined();

    // Moving t4 MUST NOT move the player because t4 was never granted move stick ownership
    harness.emitRawTouchMove({
      touches: [{ identifier: 504, clientX: 185, clientY: 240 }],
      changedTouches: [{ identifier: 504, clientX: 185, clientY: 240 }],
    });
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls.at(-1)?.[1].moveX).toBe(0);

    // 3. Missing-identifier touchcancel (touches: [], changedTouches: []) MUST force-reset both sticks!
    harness.emitTouchStart(140, 240, 601);
    harness.emitTouchMove(184, 240, 601);
    harness.emitTouchStart(640, 240, 602);
    harness.emitTouchMove(685, 240, 602);
    runtime.stepFrame(0.016);
    expect(stepSpy.mock.calls.at(-1)?.[1].moveX).toBeGreaterThan(0.8);
    expect(stepSpy.mock.calls.at(-1)?.[1].firing).toBe(true);

    // Simulate broken WeChat touchcancel omitting changedTouches identifiers with touches: []
    harness.emitRawTouchCancel({ touches: [], changedTouches: [] });
    runtime.stepFrame(0.016);
    const inputAfterCancel = stepSpy.mock.calls.at(-1)?.[1];
    expect(inputAfterCancel?.moveX).toBe(0);
    expect(inputAfterCancel?.moveZ).toBe(0);
    expect(inputAfterCancel?.firing).toBe(false);

    runtime.dispose();
  });

  it('P1-04: WeChat take_loot_to_safebox is strictly atomic and NEVER falls back to regular bag when safebox fails', () => {
    const harness = createMockWxApi({ width: 844, height: 390 });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialSeed: 20260418,
      initialScreen: 'raid',
    });

    const world = runtime.session.getWorld();
    const crate = world
      .getSnapshot()
      .containers.slice()
      .sort((a, b) => {
        const p = world.getSnapshot().player;
        return Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z);
      })[0]!;

    // Walk to nearest crate and open it
    harness.emitTouchStart(140, 240, 1);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(140 + (dx / dist) * 36, 240 + (dz / dist) * 36, 1);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(140, 240, 1);
    runtime.stepFrame(0.016);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + interactBtn.w * 0.5, interactBtn.y + interactBtn.h * 0.5, 2);
    for (let i = 0; i < 60; i += 1) {
      runtime.stepFrame(0.03);
    }

    const safeboxBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-take-safebox');
    expect(safeboxBtn).toBeDefined();

    // Force takeLootSlotToSafebox to fail (simulating full safebox with no atomic swap available)
    const safeboxSpy = vi.spyOn(runtime.session, 'takeLootSlotToSafebox').mockReturnValue(false);
    const takeLootSpy = vi.spyOn(runtime.session, 'takeLootSlot');
    const bagCountBefore = world.getSnapshot().player.bag.length;

    harness.emitTouchStart(
      safeboxBtn!.x + safeboxBtn!.w * 0.5,
      safeboxBtn!.y + safeboxBtn!.h * 0.5,
      3,
    );

    expect(safeboxSpy).toHaveBeenCalledTimes(1);
    // MUST NOT silently fall back to regular bag!
    expect(takeLootSpy).not.toHaveBeenCalled();
    expect(world.getSnapshot().player.bag.length).toBe(bagCountBefore);

    // Also verify btn-take-all delegates directly to session.takeAllRevealedLoot() (full-bag parity with H5)
    const takeAllSpy = vi.spyOn(runtime.session, 'takeAllRevealedLoot');
    const takeAllBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-take-all');
    expect(takeAllBtn).toBeDefined();
    harness.emitTouchStart(
      takeAllBtn!.x + takeAllBtn!.w * 0.5,
      takeAllBtn!.y + takeAllBtn!.h * 0.5,
      4,
    );
    expect(takeAllSpy).toHaveBeenCalledTimes(1);

    runtime.dispose();
  });

  it('shims missing canvas event methods idempotently and boots real GooseRenderer with headless: false', () => {
    const rawCanvas: WxCanvasLike = { width: 844, height: 390 };
    expect(rawCanvas.addEventListener).toBeUndefined();

    const shimmed = ensureWxCanvasEventShim(rawCanvas);
    const addRef = shimmed.addEventListener;
    const seenEvents: string[] = [];
    const onLost = (ev: unknown): void => {
      const typed = ev as { type: string; preventDefault?: () => void };
      seenEvents.push(typed.type);
      typed.preventDefault?.();
    };
    shimmed.addEventListener('webglcontextlost', onLost);

    const shimmedAgain = ensureWxCanvasEventShim(rawCanvas);
    expect(shimmedAgain.addEventListener).toBe(addRef);

    let prevented = false;
    const notCancelled = shimmedAgain.dispatchEvent({
      type: 'webglcontextlost',
      get defaultPrevented() {
        return prevented;
      },
      preventDefault() {
        prevented = true;
      },
    });
    expect(seenEvents).toEqual(['webglcontextlost']);
    expect(notCancelled).toBe(false);

    shimmedAgain.removeEventListener('webglcontextlost', onLost);
    expect(shimmedAgain.dispatchEvent({ type: 'webglcontextlost' })).toBe(true);
    expect(seenEvents).toEqual(['webglcontextlost']);

    const nativeAdd = vi.fn();
    const nativeRemove = vi.fn();
    const nativeDispatch = vi.fn(() => true);
    const preWiredCanvas: WxCanvasLike = {
      width: 320,
      height: 240,
      addEventListener: nativeAdd,
      removeEventListener: nativeRemove,
      dispatchEvent: nativeDispatch,
    };
    ensureWxCanvasEventShim(preWiredCanvas);
    expect(preWiredCanvas.addEventListener).toBe(nativeAdd);

    function createMockWebGL2Context(): Record<string, unknown> {
      const glConsts: Record<string, number> = {
        POINTS: 0,
        LINES: 1,
        LINE_LOOP: 2,
        LINE_STRIP: 3,
        TRIANGLES: 4,
        TRIANGLE_STRIP: 5,
        TRIANGLE_FAN: 6,
        VERSION: 0x1f02,
        SHADING_LANGUAGE_VERSION: 0x8b8c,
        VENDOR: 0x1f00,
        RENDERER: 0x1f01,
        MAX_TEXTURE_IMAGE_UNITS: 0x8872,
        MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
        MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
        MAX_TEXTURE_SIZE: 0x0d33,
        MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
        MAX_VERTEX_ATTRIBS: 0x8869,
        MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
        MAX_VARYING_VECTORS: 0x8dfc,
        MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
        MAX_SAMPLES: 0x8d57,
        MAX_RENDERBUFFER_SIZE: 0x84e8,
        MAX_VIEWPORT_DIMS: 0x0d3a,
        SCISSOR_BOX: 0x0c10,
        VIEWPORT: 0x0ba2,
        FRAMEBUFFER_COMPLETE: 0x8cd5,
      };
      const baseTarget: Record<string, unknown> = {
        ...glConsts,
        getContextAttributes: () => ({
          alpha: false,
          depth: true,
          stencil: true,
          antialias: true,
          premultipliedAlpha: true,
          preserveDrawingBuffer: false,
        }),
        getExtension: () => null,
        getSupportedExtensions: () => [],
        getParameter: (pname: number) => {
          if (pname === 0x1f02) return 'WebGL 2.0';
          if (pname === 0x8b8c) return 'WebGL GLSL ES 3.00';
          if (pname === 0x1f00 || pname === 0x1f01) return 'MockWxGL';
          if (pname === 0x0d3a) return new Int32Array([4096, 4096]);
          if (pname === 0x0c10 || pname === 0x0ba2) return new Int32Array([0, 0, 844, 390]);
          if (pname === 0x0d33 || pname === 0x851c || pname === 0x84e8) return 4096;
          if (pname === 0x8d57) return 4;
          return 16;
        },
        getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
        getProgramParameter: (_p: unknown, pname: number) => (pname === 0x8b82 ? true : 0),
        getShaderParameter: () => true,
        getShaderInfoLog: () => '',
        getProgramInfoLog: () => '',
        checkFramebufferStatus: () => 0x8cd5,
        createTexture: () => ({}),
        createBuffer: () => ({}),
        createProgram: () => ({}),
        createShader: () => ({}),
        createFramebuffer: () => ({}),
        createRenderbuffer: () => ({}),
        createVertexArray: () => ({}),
        getUniformLocation: () => ({}),
        getAttribLocation: () => 0,
        isContextLost: () => false,
      };
      return new Proxy(baseTarget, {
        get(target, prop) {
          if (prop in target) return target[prop as string];
          return () => {};
        },
      });
    }

    const baseHarness = createMockWxApi();
    let createdMainCanvas: WxCanvas | null = null;
    const gl2 = createMockWebGL2Context();
    const wxWithGl: WxMinigameApi = {
      ...baseHarness.wxApi,
      createCanvas() {
        const c = baseHarness.wxApi.createCanvas();
        if (createdMainCanvas === null) {
          const origGetCtx = c.getContext.bind(c);
          const rawMain: WxCanvas = {
            width: c.width,
            height: c.height,
            getContext(id: string) {
              if (id === 'webgl2' || id === 'webgl') return gl2;
              return origGetCtx(id);
            },
          };
          createdMainCanvas = rawMain;
          return rawMain;
        }
        return c;
      },
    };

    const liveRuntime = createWechatGameRuntime(wxWithGl, {
      headless: false,
      autoStartLoop: false,
      initialSeed: 20260418,
    });
    expect(createdMainCanvas).not.toBeNull();
    expect(typeof createdMainCanvas!.addEventListener).toBe('function');

    const preventDefaultSpy = vi.fn();
    createdMainCanvas!.dispatchEvent?.({
      type: 'webglcontextlost',
      preventDefault: preventDefaultSpy,
    });
    expect(preventDefaultSpy).toHaveBeenCalledTimes(1);

    liveRuntime.dispose();
    createdMainCanvas!.dispatchEvent?.({
      type: 'webglcontextlost',
      preventDefault: preventDefaultSpy,
    });
    expect(preventDefaultSpy).toHaveBeenCalledTimes(1);
  });

  it('survives transient rAF stepFrame exceptions, logs errors/rejections, and triggers GC on memory warning', () => {
    const baseHarness = createMockWxApi();
    const rafQueue: Array<{ id: number; cb: (t: number) => void }> = [];
    let nextRafId = 1;
    const cancelRafSpy = vi.fn((id: number) => {
      const idx = rafQueue.findIndex((item) => item.id === id);
      if (idx >= 0) rafQueue.splice(idx, 1);
    });
    const rtErrorSpy = vi.fn();
    const triggerGcSpy = vi.fn();
    const errorListeners: Array<(err: unknown) => void> = [];
    const rejectionListeners: Array<(res: WxUnhandledRejectionResult) => void> = [];
    const memListeners: Array<(res?: WxMemoryWarningResult) => void> = [];

    const wxApi: WxMinigameApi = {
      ...baseHarness.wxApi,
      requestAnimationFrame(cb) {
        const id = nextRafId++;
        rafQueue.push({ id, cb });
        return id;
      },
      cancelAnimationFrame: cancelRafSpy,
      getRealtimeLogManager: () => ({ error: rtErrorSpy }),
      triggerGC: triggerGcSpy,
      onError(cb) {
        errorListeners.push(cb);
      },
      offError(cb) {
        const idx = errorListeners.indexOf(cb);
        if (idx >= 0) errorListeners.splice(idx, 1);
      },
      onUnhandledRejection(cb) {
        rejectionListeners.push(cb);
      },
      offUnhandledRejection(cb) {
        const idx = rejectionListeners.indexOf(cb);
        if (idx >= 0) rejectionListeners.splice(idx, 1);
      },
      onMemoryWarning(cb) {
        memListeners.push(cb);
      },
      offMemoryWarning(cb) {
        const idx = memListeners.indexOf(cb);
        if (idx >= 0) memListeners.splice(idx, 1);
      },
    };

    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(wxApi, {
      headless: true,
      renderer: spyRenderer,
      autoStartLoop: true,
      now: () => 1000,
    });

    expect(rafQueue).toHaveLength(1);
    let failNextRender = true;
    spyRenderer.renderSpy.mockImplementation(() => {
      if (failNextRender) {
        failNextRender = false;
        throw new Error('transient WebGL frame error');
      }
    });

    const firstTick = rafQueue.shift()!;
    expect(() => firstTick.cb(1016)).not.toThrow();
    expect(rtErrorSpy).toHaveBeenCalledTimes(1);
    expect(String(rtErrorSpy.mock.calls[0]?.[0])).toContain('raf.stepFrame');
    expect(String(rtErrorSpy.mock.calls[0]?.[1])).toContain('transient WebGL frame error');
    expect(rafQueue).toHaveLength(1);

    const rendersBeforeRecovery = spyRenderer.renderSpy.mock.calls.length;
    const secondTick = rafQueue.shift()!;
    expect(() => secondTick.cb(1032)).not.toThrow();
    expect(spyRenderer.renderSpy.mock.calls.length).toBe(rendersBeforeRecovery + 1);
    expect(rafQueue).toHaveLength(1);

    errorListeners.forEach((fn) => fn(new Error('uncaught host error')));
    rejectionListeners.forEach((fn) => fn({ reason: 'promise rejected' }));
    expect(rtErrorSpy).toHaveBeenCalledTimes(3);

    memListeners.forEach((fn) => fn({ level: 10 }));
    expect(triggerGcSpy).toHaveBeenCalledTimes(1);

    runtime.dispose();
    expect(cancelRafSpy).toHaveBeenCalledTimes(1);
    errorListeners.forEach((fn) => fn(new Error('after dispose')));
    memListeners.forEach((fn) => fn({ level: 15 }));
    expect(rtErrorSpy).toHaveBeenCalledTimes(3);
    expect(triggerGcSpy).toHaveBeenCalledTimes(1);
  });

  it('applies UpdateManager immediately on title/hideout and defers update during active raid until return', () => {
    function makeUpdateHarness() {
      const baseHarness = createMockWxApi();
      const readyCallbacks: Array<() => void> = [];
      const applyUpdateSpy = vi.fn();
      const updateManager: WxUpdateManager = {
        onUpdateReady(cb) {
          readyCallbacks.push(cb);
        },
        applyUpdate: applyUpdateSpy,
      };
      const wxApi: WxMinigameApi = {
        ...baseHarness.wxApi,
        getUpdateManager: () => updateManager,
      };
      return {
        baseHarness,
        wxApi,
        applyUpdateSpy,
        fireUpdateReady() {
          for (const cb of readyCallbacks) cb();
        },
      };
    }

    const immediateCase = makeUpdateHarness();
    const titleRuntime = createWechatGameRuntime(immediateCase.wxApi, {
      headless: true,
      initialScreen: 'hideout',
    });
    expect(titleRuntime.monitors.pendingUpdate).toBe(false);
    immediateCase.fireUpdateReady();
    expect(immediateCase.applyUpdateSpy).toHaveBeenCalledTimes(1);
    expect(titleRuntime.monitors.pendingUpdate).toBe(false);
    titleRuntime.dispose();

    const deferredPauseCase = makeUpdateHarness();
    const raidRuntime = createWechatGameRuntime(deferredPauseCase.wxApi, {
      headless: true,
      initialScreen: 'raid',
    });
    deferredPauseCase.fireUpdateReady();
    expect(deferredPauseCase.applyUpdateSpy).not.toHaveBeenCalled();
    expect(raidRuntime.monitors.pendingUpdate).toBe(true);

    raidRuntime.stepFrame(0.016);
    expect(deferredPauseCase.applyUpdateSpy).not.toHaveBeenCalled();
    expect(raidRuntime.monitors.pendingUpdate).toBe(true);

    const pauseBtn = raidRuntime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-pause')!;
    deferredPauseCase.baseHarness.emitTouchStart(pauseBtn.x + 18, pauseBtn.y + 18, 1);
    const toHideoutBtn = raidRuntime
      .getLastHudLayout()
      .hitRects.find((r) => r.id === 'btn-hideout-pause')!;
    deferredPauseCase.baseHarness.emitTouchStart(
      toHideoutBtn.x + toHideoutBtn.w * 0.5,
      toHideoutBtn.y + toHideoutBtn.h * 0.5,
      2,
    );

    expect(raidRuntime.session.getScreen()).toBe('hideout');
    expect(deferredPauseCase.applyUpdateSpy).toHaveBeenCalledTimes(1);
    expect(raidRuntime.monitors.pendingUpdate).toBe(false);
    raidRuntime.dispose();

    const deferredSettleCase = makeUpdateHarness();
    const settleRuntime = createWechatGameRuntime(deferredSettleCase.wxApi, {
      headless: true,
      initialScreen: 'raid',
    });
    deferredSettleCase.fireUpdateReady();
    expect(deferredSettleCase.applyUpdateSpy).not.toHaveBeenCalled();

    vi.spyOn(settleRuntime.session, 'getScreen').mockReturnValue('settlement');
    settleRuntime.stepFrame(0.016);
    expect(deferredSettleCase.applyUpdateSpy).toHaveBeenCalledTimes(1);
    expect(settleRuntime.monitors.pendingUpdate).toBe(false);
    settleRuntime.dispose();
  });

  it('prefers wx.getWindowInfo + wx.getDeviceInfo over deprecated getSystemInfoSync and guards bootWechatGame', () => {
    const baseHarness = createMockWxApi();
    const sysInfoSpy = vi.fn(() => ({
      windowWidth: 640,
      windowHeight: 360,
      pixelRatio: 1,
    }));
    let winW = 896;
    let winH = 414;
    const getWindowInfoSpy = vi.fn(() => ({
      windowWidth: winW,
      windowHeight: winH,
      screenWidth: winW,
      screenHeight: winH,
      pixelRatio: 2,
    }));
    const getDeviceInfoSpy = vi.fn(() => ({
      platform: 'ios',
      benchmarkLevel: 30,
    }));

    const modernWx: WxMinigameApi = {
      ...baseHarness.wxApi,
      getSystemInfoSync: sysInfoSpy,
      getWindowInfo: getWindowInfoSpy,
      getDeviceInfo: getDeviceInfoSpy,
    };

    const env = readWxEnvInfo(modernWx);
    expect(env.windowWidth).toBe(896);
    expect(env.windowHeight).toBe(414);
    expect(env.pixelRatio).toBe(2);
    expect(env.platform).toBe('ios');
    expect(sysInfoSpy).not.toHaveBeenCalled();

    const runtime = createWechatGameRuntime(modernWx, { headless: true });
    expect(runtime.getLastHudLayout().width).toBe(896);
    expect(runtime.getLastHudLayout().height).toBe(414);
    expect(sysInfoSpy).not.toHaveBeenCalled();

    winW = 926;
    winH = 428;
    baseHarness.emitWindowResize(926, 428);
    expect(runtime.getLastHudLayout().width).toBe(926);
    expect(runtime.getLastHudLayout().height).toBe(428);
    expect(sysInfoSpy).not.toHaveBeenCalled();
    runtime.dispose();

    expect(resolveWxGlobalRoot()).toBeDefined();
    const g = globalThis as Record<string, unknown>;
    const prevWx = g['wx'];
    const bootErrorSpy = vi.fn();
    try {
      g['wx'] = {
        ...modernWx,
        getSystemInfoSync: undefined,
        createCanvas() {
          throw new Error('canvas init failure');
        },
        getRealtimeLogManager: () => ({ error: bootErrorSpy }),
      };
      expect(bootWechatGame()).toBeNull();
      expect(bootErrorSpy).toHaveBeenCalledTimes(1);
    } finally {
      if (prevWx === undefined) {
        delete g['wx'];
      } else {
        g['wx'] = prevWx;
      }
    }

    const standaloneMonitors = new WxRuntimeMonitors(modernWx);
    expect(standaloneMonitors.pendingUpdate).toBe(false);
    standaloneMonitors.dispose();
  });

  it('renders 48-char health notice and 12+ badge on title cover bottom strip only and keeps single public/game.json', () => {
    const expectedNotice =
      '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。';
    expect(COPY_COMPLIANCE.ageBadge).toBe('12+');
    expect(COPY_COMPLIANCE.healthNoticeLine1 + COPY_COMPLIANCE.healthNoticeLine2).toBe(
      expectedNotice,
    );
    expect(COPY_COMPLIANCE.healthNoticeFull).toBe(expectedNotice);

    for (const vp of [
      { width: 844, height: 390 },
      { width: 667, height: 375 },
    ]) {
      const harness = createMockWxApi(vp);
      const runtime = createWechatGameRuntime(harness.wxApi, {
        headless: true,
        initialSeed: 20260418,
      });

      const titleLayout = runtime.getLastHudLayout();
      expect(titleLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
      expect(harness.textDraws.filter((t) => t.y < titleLayout.height * 0.15)).toEqual([]);

      const ageDraw = harness.textDraws.find((t) => t.text === '12+');
      const line1Draw = harness.textDraws.find((t) => t.text === COPY_COMPLIANCE.healthNoticeLine1);
      const line2Draw = harness.textDraws.find((t) => t.text === COPY_COMPLIANCE.healthNoticeLine2);
      expect(ageDraw).toBeDefined();
      expect(line1Draw).toBeDefined();
      expect(line2Draw).toBeDefined();
      expect(ageDraw!.y).toBeGreaterThanOrEqual(titleLayout.height * 0.85);
      expect(line1Draw!.y).toBeGreaterThanOrEqual(titleLayout.height * 0.85);
      expect(line2Draw!.y).toBeGreaterThanOrEqual(titleLayout.height * 0.85);

      const enterBtn = titleLayout.hitRects.find((r) => r.id === 'btn-enter-title')!;
      harness.textDraws.length = 0;
      harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

      expect(runtime.session.getHudViewModel().titleCoverVisible).toBe(false);
      expect(harness.textDraws.some((t) => t.text === '12+')).toBe(false);
      expect(
        harness.textDraws.some(
          (t) =>
            t.text === COPY_COMPLIANCE.healthNoticeLine1 ||
            t.text === COPY_COMPLIANCE.healthNoticeLine2,
        ),
      ).toBe(false);

      runtime.session.deployRaid();
      harness.textDraws.length = 0;
      runtime.stepFrame(0.016);
      expect(runtime.getLastHudLayout().hudAreaRatio).toBeLessThanOrEqual(0.12);
      expect(harness.textDraws.some((t) => t.text === '12+')).toBe(false);
      expect(
        harness.textDraws.some(
          (t) =>
            t.text === COPY_COMPLIANCE.healthNoticeLine1 ||
            t.text === COPY_COMPLIANCE.healthNoticeLine2,
        ),
      ).toBe(false);

      runtime.dispose();
    }

    const gameRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
    const h5Html = readFileSync(resolve(gameRoot, 'apps/h5/index.html'), 'utf8');
    const h5HudSrc = readFileSync(resolve(gameRoot, 'apps/h5/src/ui/hud-view.ts'), 'utf8');
    expect(h5Html).toContain('id="title-age-badge"');
    expect(h5Html).toContain('id="title-health-line1"');
    expect(h5Html).toContain('id="title-health-line2"');
    expect(h5HudSrc).toContain('COPY_COMPLIANCE.ageBadge');
    expect(h5HudSrc).toContain('COPY_COMPLIANCE.healthNoticeLine1');
    expect(h5HudSrc).toContain('COPY_COMPLIANCE.healthNoticeLine2');

    expect(existsSync(resolve(gameRoot, 'apps/wechat-game/game.json'))).toBe(false);
    const publicGameJsonPath = resolve(gameRoot, 'apps/wechat-game/public/game.json');
    expect(existsSync(publicGameJsonPath)).toBe(true);
    const publicGameJson = JSON.parse(readFileSync(publicGameJsonPath, 'utf8')) as {
      deviceOrientation?: string;
    };
    expect(publicGameJson.deviceOrientation).toBe('landscape');
    const projectConfig = JSON.parse(
      readFileSync(resolve(gameRoot, 'apps/wechat-game/project.config.json'), 'utf8'),
    ) as { miniprogramRoot?: string };
    expect(projectConfig.miniprogramRoot).toBe('../../dist/wechat/');
  });

  it('honors landscape SafeAreaInsets across controls, joysticks, and resize while keeping <=12% HUD and >=35% loot corridor', () => {
    const baseHarness = createMockWxApi({
      width: 852,
      height: 393,
      throwOnRead: true,
    });
    let curW = 852;
    let curH = 393;
    let curSafe: WxSafeAreaRect = {
      left: 59,
      top: 0,
      right: 793,
      bottom: 372,
      width: 734,
      height: 372,
    };

    const notchedWx: WxMinigameApi = {
      ...baseHarness.wxApi,
      getWindowInfo: () => ({
        windowWidth: curW,
        windowHeight: curH,
        screenWidth: curW,
        screenHeight: curH,
        pixelRatio: 3,
        safeArea: curSafe,
      }),
      getMenuButtonBoundingClientRect: () => ({
        left: 696,
        top: 8,
        width: 87,
        height: 32,
        right: 783,
        bottom: 40,
      }),
    };

    const env = readWxEnvInfo(notchedWx);
    expect(env.safeArea).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });
    expect(resolveSafeAreaInsets(844, 390, { left: 999, top: 0, right: 100, bottom: 390 })).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });

    const runtime = createWechatGameRuntime(notchedWx, {
      headless: true,
      initialSeed: 20260418,
    });

    const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
    baseHarness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

    const hideoutLayout = runtime.getLastHudLayout();
    expect(hideoutLayout.safeArea).toEqual({ top: 0, right: 59, bottom: 21, left: 59 });
    expect(hideoutLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    const stashBtn = hideoutLayout.hitRects.find((r) => r.id === 'hideout-stash')!;
    expect(stashBtn.y + stashBtn.h).toBeLessThanOrEqual(372);

    runtime.session.deployRaid();
    baseHarness.textDraws.length = 0;
    runtime.stepFrame(0.016);

    const raidLayout = runtime.getLastHudLayout();
    expect(raidLayout.hudAreaRatio).toBeLessThanOrEqual(0.12);
    expect(baseHarness.textDraws.filter((t) => t.y < raidLayout.height * 0.15)).toEqual([]);

    const readOnlyText = baseHarness.textDraws.find((t) => t.text === '只读')!;
    expect(readOnlyText).toBeDefined();
    expect(readOnlyText.x).toBeGreaterThanOrEqual(59);
    expect(readOnlyText.y).toBeLessThanOrEqual(372);

    const reloadBtn = raidLayout.hitRects.find((r) => r.id === 'btn-reload')!;
    const rollBtn = raidLayout.hitRects.find((r) => r.id === 'btn-roll')!;
    const bagSlot = raidLayout.hitRects.find((r) => r.id === 'slot-bag')!;
    expect(reloadBtn.x + reloadBtn.w).toBeLessThanOrEqual(793);
    expect(rollBtn.x + rollBtn.w).toBeLessThanOrEqual(793);
    expect(bagSlot.y + bagSlot.h).toBeLessThanOrEqual(372);

    const stickRest = getRightStickRestCenter(curW, curH, raidLayout.safeArea);
    const reloadDist =
      Math.hypot(
        reloadBtn.x + reloadBtn.w * 0.5 - stickRest.x,
        reloadBtn.y + reloadBtn.h * 0.5 - stickRest.y,
      ) -
      reloadBtn.w * 0.5 -
      stickRest.radius;
    const rollDist =
      Math.hypot(
        rollBtn.x + rollBtn.w * 0.5 - stickRest.x,
        rollBtn.y + rollBtn.h * 0.5 - stickRest.y,
      ) -
      rollBtn.w * 0.5 -
      stickRest.radius;
    expect(reloadDist).toBeGreaterThanOrEqual(32);
    expect(rollDist).toBeGreaterThanOrEqual(32);

    baseHarness.arcDraws.length = 0;
    baseHarness.emitTouchStart(10, 388, 20);
    baseHarness.emitTouchStart(845, 388, 21);
    const stickArcs = baseHarness.arcDraws.filter((a) => a.radius >= 33);
    expect(stickArcs.length).toBeGreaterThanOrEqual(2);
    const leftStickArc = stickArcs.find((a) => a.x < curW * 0.5)!;
    const rightStickArc = stickArcs.find((a) => a.x >= curW * 0.5)!;
    expect(leftStickArc.x - leftStickArc.radius).toBeGreaterThanOrEqual(59);
    expect(leftStickArc.y + leftStickArc.radius).toBeLessThanOrEqual(372);
    expect(rightStickArc.x + rightStickArc.radius).toBeLessThanOrEqual(793);
    expect(rightStickArc.y + rightStickArc.radius).toBeLessThanOrEqual(372);
    expect(runtime.getLastHudLayout().hudAreaRatio).toBeLessThanOrEqual(0.12);
    baseHarness.emitTouchEnd(10, 388, 20);
    baseHarness.emitTouchEnd(845, 388, 21);

    const world = runtime.session.getWorld();
    const crate = world.getSnapshot().containers[0]!;
    baseHarness.emitTouchStart(150, 240, 30);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      baseHarness.emitTouchMove(150 + (dx / dist) * 44, 240 + (dz / dist) * 44, 30);
      runtime.stepFrame(0.03);
    }
    baseHarness.emitTouchEnd(150, 240, 30);
    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    expect(interactBtn.x + interactBtn.w).toBeLessThanOrEqual(793);
    baseHarness.emitTouchStart(interactBtn.x + 20, interactBtn.y + 20, 31);
    baseHarness.emitTouchEnd(interactBtn.x + 20, interactBtn.y + 20, 31);

    const lootRects = runtime.getLastHudLayout().hitRects;
    const bagBackdrop = lootRects.find((r) => r.id === 'panel-backdrop-bag')!;
    const containerBackdrop = lootRects.find((r) => r.id === 'panel-backdrop-container')!;
    expect(bagBackdrop.x).toBeGreaterThanOrEqual(59);
    expect(containerBackdrop.x + containerBackdrop.w).toBeLessThanOrEqual(793);
    const openCorridorRatio =
      (containerBackdrop.x - (bagBackdrop.x + bagBackdrop.w)) / curW;
    expect(openCorridorRatio).toBeGreaterThanOrEqual(0.35);

    curW = 844;
    curH = 390;
    curSafe = { left: 47, top: 0, right: 797, bottom: 369 };
    baseHarness.emitWindowResize(844, 390);
    expect(runtime.getLastHudLayout().safeArea).toEqual({
      top: 0,
      right: 47,
      bottom: 21,
      left: 47,
    });

    runtime.dispose();
  });

  it('registers WeChat native share menu and callbacks with COPY_SHARE and zero reward side effects', () => {
    const baseHarness = createMockWxApi();
    const showShareMenuSpy = vi.fn();
    let shareAppCb: (() => { title: string }) | null = null;
    let shareTimelineCb: (() => { title: string }) | null = null;
    const offShareAppSpy = vi.fn();
    const offShareTimelineSpy = vi.fn();

    const shareWx: WxMinigameApi = {
      ...baseHarness.wxApi,
      showShareMenu: showShareMenuSpy,
      onShareAppMessage(cb) {
        shareAppCb = cb;
      },
      offShareAppMessage: offShareAppSpy,
      onShareTimeline(cb) {
        shareTimelineCb = cb;
      },
      offShareTimeline: offShareTimelineSpy,
    };

    const runtime = createWechatGameRuntime(shareWx, {
      headless: true,
      initialSeed: 20260418,
    });

    expect(showShareMenuSpy).toHaveBeenCalledWith({
      menus: ['shareAppMessage', 'shareTimeline'],
    });
    expect(shareAppCb).not.toBeNull();
    expect(shareTimelineCb).not.toBeNull();

    const cashBefore = runtime.session.getProfile().cash;
    const stashBefore = runtime.session.getProfile().stash.length;
    expect(shareAppCb!()).toEqual({ title: COPY_SHARE.appMessageTitle });
    expect(shareTimelineCb!()).toEqual({ title: COPY_SHARE.timelineTitle });
    expect(runtime.session.getProfile().cash).toBe(cashBefore);
    expect(runtime.session.getProfile().stash.length).toBe(stashBefore);

    runtime.dispose();
    expect(offShareAppSpy).toHaveBeenCalledTimes(1);
    expect(offShareTimelineSpy).toHaveBeenCalledTimes(1);
  });

  it('quantizes sub-pixel HUD coordinates to skip redundant full-canvas redraws while keeping structural transitions instant', () => {
    const harness = createMockWxApi({ width: 844, height: 390, dpr: 2 });
    const spyRenderer = createSpyRenderer();
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      renderer: spyRenderer,
      initialScreen: 'raid',
      initialSeed: 20260418,
    });

    const hudCanvas = new WxHudCanvas(
      (_w, _h) => harness.wxApi.createCanvas(),
      844,
      390,
      1.5,
      null,
    );
    const hudVm = runtime.session.getHudViewModel();
    const baseDraw = {
      hud: hudVm,
      loot: null,
      hideout: null,
      settlement: null,
      minimap: null,
      muted: false,
      bagOnly: false,
      moveStick: {
        active: true,
        originX: 140.1,
        originY: 240.1,
        knobX: 164.1,
        knobY: 240.1,
        radius: 38,
      },
      aimStick: {
        active: true,
        originX: 660.1,
        originY: 240.1,
        knobX: 680.1,
        knobY: 240.1,
        radius: 38,
        firing: false,
        cancelled: false,
      },
      critFlash: null,
      damageArc: null,
      damageFloats: [{ id: 1, x: 410.1, y: 180.1, text: '24', crit: false, alpha: 0.91 }],
      extractionDir: { dx: 300.1, dy: 40.02, distanceMeters: 28.1, onScreen: false },
      playerOverhead: { x: 422.1, y: 194.1, visible: true },
    };

    expect(hudCanvas.render(baseDraw)).toBe(true);
    expect(
      hudCanvas.render({
        ...baseDraw,
        moveStick: { ...baseDraw.moveStick, knobX: 164.4, knobY: 240.4 },
        aimStick: { ...baseDraw.aimStick, knobX: 680.4, knobY: 240.4 },
        damageFloats: [{ id: 1, x: 410.4, y: 180.4, text: '24', crit: false, alpha: 0.91 }],
        extractionDir: { dx: 300.8, dy: 40.11, distanceMeters: 28.2, onScreen: false },
        playerOverhead: { x: 422.4, y: 194.4, visible: true },
      }),
    ).toBe(false);

    expect(
      hudCanvas.render({
        ...baseDraw,
        aimStick: { ...baseDraw.aimStick, firing: true },
      }),
    ).toBe(true);

    expect(
      hudCanvas.render({
        ...baseDraw,
        aimStick: { ...baseDraw.aimStick, firing: true, knobX: 686.2 },
      }),
    ).toBe(true);

    hudCanvas.dispose();
    runtime.dispose();
  });

  it('steps quality down from high (dpr 1.5, PCFSoftShadowMap) to balanced (dpr 1, PCFShadowMap) when raid FPS < 46 for >= 3.0s', () => {
    const baseHarness = createMockWxApi({ width: 844, height: 390, dpr: 2 });
    const glConsts: Record<string, number> = {
      POINTS: 0,
      LINES: 1,
      LINE_LOOP: 2,
      LINE_STRIP: 3,
      TRIANGLES: 4,
      TRIANGLE_STRIP: 5,
      TRIANGLE_FAN: 6,
      VERSION: 0x1f02,
      SHADING_LANGUAGE_VERSION: 0x8b8c,
      VENDOR: 0x1f00,
      RENDERER: 0x1f01,
      MAX_TEXTURE_IMAGE_UNITS: 0x8872,
      MAX_VERTEX_TEXTURE_IMAGE_UNITS: 0x8b4c,
      MAX_COMBINED_TEXTURE_IMAGE_UNITS: 0x8b4d,
      MAX_TEXTURE_SIZE: 0x0d33,
      MAX_CUBE_MAP_TEXTURE_SIZE: 0x851c,
      MAX_VERTEX_ATTRIBS: 0x8869,
      MAX_VERTEX_UNIFORM_VECTORS: 0x8dfb,
      MAX_VARYING_VECTORS: 0x8dfc,
      MAX_FRAGMENT_UNIFORM_VECTORS: 0x8dfd,
      MAX_SAMPLES: 0x8d57,
      MAX_RENDERBUFFER_SIZE: 0x84e8,
      MAX_VIEWPORT_DIMS: 0x0d3a,
      SCISSOR_BOX: 0x0c10,
      VIEWPORT: 0x0ba2,
      FRAMEBUFFER_COMPLETE: 0x8cd5,
    };
    const glTarget: Record<string, unknown> = {
      ...glConsts,
      getContextAttributes: () => ({
        alpha: false,
        depth: true,
        stencil: true,
        antialias: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: false,
      }),
      getExtension: () => null,
      getSupportedExtensions: () => [],
      getParameter: (pname: number) => {
        if (pname === 0x1f02) return 'WebGL 2.0';
        if (pname === 0x8b8c) return 'WebGL GLSL ES 3.00';
        if (pname === 0x1f00 || pname === 0x1f01) return 'MockWxGL';
        if (pname === 0x0d3a) return new Int32Array([4096, 4096]);
        if (pname === 0x0c10 || pname === 0x0ba2) return new Int32Array([0, 0, 844, 390]);
        if (pname === 0x0d33 || pname === 0x851c || pname === 0x84e8) return 4096;
        if (pname === 0x8d57) return 4;
        return 16;
      },
      getShaderPrecisionFormat: () => ({ rangeMin: 127, rangeMax: 127, precision: 23 }),
      getProgramParameter: (_p: unknown, pname: number) => (pname === 0x8b82 ? true : 0),
      getShaderParameter: () => true,
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      checkFramebufferStatus: () => 0x8cd5,
      createTexture: () => ({}),
      createBuffer: () => ({}),
      createProgram: () => ({}),
      createShader: () => ({}),
      createFramebuffer: () => ({}),
      createRenderbuffer: () => ({}),
      createVertexArray: () => ({}),
      getUniformLocation: () => ({}),
      getAttribLocation: () => 0,
      isContextLost: () => false,
    };
    const gl2 = new Proxy(glTarget, {
      get(target, prop) {
        if (prop in target) return target[prop as string];
        return () => {};
      },
    });

    let mainCanvas: WxCanvas | null = null;
    const wxWithGl: WxMinigameApi = {
      ...baseHarness.wxApi,
      createCanvas() {
        const c = baseHarness.wxApi.createCanvas();
        if (mainCanvas === null) {
          const origGetCtx = c.getContext.bind(c);
          mainCanvas = ensureWxCanvasEventShim({
            width: c.width,
            height: c.height,
            getContext(id: string) {
              if (id === 'webgl2' || id === 'webgl') return gl2;
              return origGetCtx(id);
            },
          });
          return mainCanvas;
        }
        return c;
      },
    };

    const runtime = createWechatGameRuntime(wxWithGl, {
      headless: false,
      autoStartLoop: false,
      initialSeed: 20260418,
    });

    expect(runtime.getQualityTier()).toBe('high');
    expect(runtime.getLastHudLayout().dpr).toBe(2);

    for (let i = 0; i < 120; i += 1) {
      runtime.stepFrame(1 / 30);
    }
    expect(runtime.getQualityTier()).toBe('high');
    expect(runtime.getLastHudLayout().dpr).toBe(2);

    runtime.session.deployRaid();
    for (let i = 0; i < 115; i += 1) {
      runtime.stepFrame(1 / 30);
    }
    expect(runtime.getQualityTier()).toBe('balanced');
    expect(runtime.getLastHudLayout().dpr).toBe(1);

    const standaloneCanvas = ensureWxCanvasEventShim({
      width: 844,
      height: 390,
      getContext(id: string) {
        if (id === 'webgl2' || id === 'webgl') return gl2;
        return null;
      },
    } as unknown as WxCanvas);
    const directRenderer = new GooseRenderer(
      {
        canvas: standaloneCanvas,
        width: 844,
        height: 390,
        dpr: 2,
        platform: {
          createOffscreenCanvas: (_w, _h) => baseHarness.wxApi.createCanvas(),
          getViewportMetrics: () => ({ width: 844, height: 390, dpr: 2 }),
          now: () => 1000,
        },
      },
      runtime.session.getWorld().map,
    );
    expect(directRenderer.getQualityTier()).toBe('high');
    expect(directRenderer.getEffectivePixelRatio()).toBe(1.5);
    expect(directRenderer.getShadowMapType()).toBe(PCFSoftShadowMap);

    for (let i = 0; i < 32; i += 1) {
      directRenderer.updateAdaptiveQuality(0.1, true, 36);
    }
    expect(directRenderer.getQualityTier()).toBe('balanced');
    expect(directRenderer.getEffectivePixelRatio()).toBe(1);
    expect(directRenderer.getShadowMapType()).toBe(PCFShadowMap);

    directRenderer.dispose();
    runtime.dispose();
  });

  it('renders item $ value badges in loot/bag/safebox, raid pause loot-loss warning, and settlement 本局未保存 when write-locked', () => {
    const harness = createMockWxApi({ throwOnRead: true });
    const runtime = createWechatGameRuntime(harness.wxApi, {
      headless: true,
      initialScreen: 'raid',
      initialSeed: 20260418,
    });

    const pauseBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-pause')!;
    harness.textDraws.length = 0;
    harness.emitTouchStart(pauseBtn.x + 18, pauseBtn.y + 18, 1);
    harness.emitTouchEnd(pauseBtn.x + 18, pauseBtn.y + 18, 1);
    expect(
      harness.textDraws.some((t) => t.text === COPY_NOTICES.pauseLootLossWarning),
    ).toBe(false);
    const resumeBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-resume')!;
    harness.emitTouchStart(resumeBtn.x + 20, resumeBtn.y + 20, 2);
    harness.emitTouchEnd(resumeBtn.x + 20, resumeBtn.y + 20, 2);

    const world = runtime.session.getWorld();
    const crate = world.getSnapshot().containers[0]!;
    harness.emitTouchStart(150, 240, 3);
    for (let i = 0; i < 160; i += 1) {
      const snap = world.getSnapshot();
      if (snap.interactPrompt?.kind === 'container') break;
      const dx = crate.x - snap.player.x;
      const dz = crate.z - snap.player.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      harness.emitTouchMove(150 + (dx / dist) * 44, 240 + (dz / dist) * 44, 3);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(150, 240, 3);

    const interactBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-interact')!;
    harness.emitTouchStart(interactBtn.x + 20, interactBtn.y + 20, 4);
    harness.emitTouchEnd(interactBtn.x + 20, interactBtn.y + 20, 4);

    harness.textDraws.length = 0;
    for (let i = 0; i < 45; i += 1) {
      runtime.stepFrame(0.03);
    }

    const lootVm = runtime.session.getLootOverlayViewModel(false)!;
    const expectedValues = lootVm.containerSlots
      .filter((s) => s.revealed && !s.taken && s.valueText !== null)
      .map((s) => s.valueText!);
    expect(expectedValues.length).toBeGreaterThan(0);
    for (const valText of expectedValues) {
      expect(harness.textDraws.some((t) => t.text === valText)).toBe(true);
    }

    const takeAllBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-take-all')!;
    harness.textDraws.length = 0;
    harness.emitTouchStart(takeAllBtn.x + 20, takeAllBtn.y + 20, 5);
    harness.emitTouchEnd(takeAllBtn.x + 20, takeAllBtn.y + 20, 5);
    const bagAfterTake = runtime.session.getLootOverlayViewModel(false)!;
    expect(bagAfterTake.bagSlots.length).toBeGreaterThan(0);
    for (const bagSlot of bagAfterTake.bagSlots) {
      if (bagSlot.valueText !== null) {
        expect(harness.textDraws.some((t) => t.text === bagSlot.valueText)).toBe(true);
      }
    }

    const closeLootBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-close-loot')!;
    harness.emitTouchStart(closeLootBtn.x + 18, closeLootBtn.y + 18, 6);
    harness.emitTouchEnd(closeLootBtn.x + 18, closeLootBtn.y + 18, 6);

    harness.textDraws.length = 0;
    harness.emitTouchStart(pauseBtn.x + 18, pauseBtn.y + 18, 7);
    harness.emitTouchEnd(pauseBtn.x + 18, pauseBtn.y + 18, 7);
    expect(
      harness.textDraws.some((t) => t.text === COPY_NOTICES.pauseLootLossWarning),
    ).toBe(true);

    const resumeAfterWarn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-resume')!;
    harness.emitTouchStart(resumeAfterWarn.x + 20, resumeAfterWarn.y + 20, 8);
    harness.emitTouchEnd(resumeAfterWarn.x + 20, resumeAfterWarn.y + 20, 8);

    const extractRoute = [
      { x: 10.5, z: -18.8 },
      { x: 24.5, z: -21.6 },
      { x: 30.8, z: -21.8 },
    ];
    harness.emitTouchStart(150, 240, 9);
    let wpIdx = 0;
    for (let i = 0; i < 600 && wpIdx < extractRoute.length; i += 1) {
      const snap = world.getSnapshot();
      if (snap.phase !== 'playing') break;
      const wp = extractRoute[wpIdx]!;
      const dx = wp.x - snap.player.x;
      const dz = wp.z - snap.player.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= 0.45) {
        wpIdx += 1;
        continue;
      }
      harness.emitTouchMove(150 + (dx / dist) * 44, 240 + (dz / dist) * 44, 9);
      runtime.stepFrame(0.03);
    }
    harness.emitTouchEnd(150, 240, 9);

    harness.textDraws.length = 0;
    for (let i = 0; i < 160; i += 1) {
      if (runtime.session.getScreen() === 'settlement') break;
      runtime.stepFrame(0.03);
    }
    expect(runtime.session.getScreen()).toBe('settlement');
    expect(
      harness.textDraws.some((t) => t.text === COPY_NOTICES.settlementReadOnlyNotice),
    ).toBe(true);

    runtime.dispose();
  });

  it('keeps all 5 hideout station buttons anchored dead-center across $0, $115, and $9999 while staying <= 12% HUD area', () => {
    const stationIds = [
      'hideout-stash',
      'hideout-workbench',
      'hideout-merchant',
      'hideout-mirror',
      'hideout-deploy',
    ] as const;

    const runWithCash = (cash: number) => {
      const harness = createMockWxApi();
      const spyRenderer = createSpyRenderer();
      if (cash > 0) {
        const seedRuntime = createWechatGameRuntime(harness.wxApi, {
          headless: true,
          renderer: spyRenderer,
          initialSeed: 20260418,
        });
        const profile = JSON.parse(harness.storage.get(PROFILE_STORAGE_KEY) ?? '{}');
        if (Object.keys(profile).length === 0) {
          seedRuntime.session.setMuted(true);
          seedRuntime.session.setMuted(false);
        }
        const persisted = JSON.parse(harness.storage.get(PROFILE_STORAGE_KEY)!);
        persisted.cash = cash;
        harness.storage.set(PROFILE_STORAGE_KEY, JSON.stringify(persisted));
        seedRuntime.dispose();
      }

      harness.textDraws.length = 0;
      const runtime = createWechatGameRuntime(harness.wxApi, {
        headless: true,
        renderer: spyRenderer,
        initialSeed: 20260418,
      });
      const enterBtn = runtime.getLastHudLayout().hitRects.find((r) => r.id === 'btn-enter-title')!;
      harness.textDraws.length = 0;
      harness.emitTouchStart(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);
      harness.emitTouchEnd(enterBtn.x + enterBtn.w * 0.5, enterBtn.y + enterBtn.h * 0.5, 1);

      const layout = runtime.getLastHudLayout();
      const top15Y = layout.height * 0.15;
      expect(harness.textDraws.filter((t) => t.y < top15Y)).toEqual([]);
      expect(layout.hudAreaRatio).toBeLessThanOrEqual(0.12);

      const rects = stationIds.map((id) => {
        const hit = layout.hitRects.find((r) => r.id === id);
        expect(hit, `missing ${id}`).toBeDefined();
        return { id, x: hit!.x, y: hit!.y, w: hit!.w, h: hit!.h };
      });
      const leftMargin = rects[0]!.x;
      const rightMargin = layout.width - (rects[4]!.x + rects[4]!.w);
      expect(Math.abs(leftMargin - rightMargin)).toBeLessThanOrEqual(1);

      const texts = harness.textDraws.slice();
      runtime.dispose();
      return { layout, rects, texts };
    };

    const s0 = runWithCash(0);
    const s115 = runWithCash(115);
    const s9999 = runWithCash(9999);

    expect(s115.rects).toEqual(s0.rects);
    expect(s9999.rects).toEqual(s0.rects);

    expect(s0.texts.some((t) => t.text.startsWith('$'))).toBe(false);
    const cash115 = s115.texts.find((t) => t.text === '$115');
    const cash9999 = s9999.texts.find((t) => t.text === '$9999');
    expect(cash115).toBeDefined();
    expect(cash9999).toBeDefined();
    expect(cash115!.x).toBeGreaterThan(s115.rects[4]!.x + s115.rects[4]!.w);
    expect(cash9999!.x).toBeGreaterThan(s9999.rects[4]!.x + s9999.rects[4]!.w);
    expect(s9999.layout.persistentAreaPx).toBeGreaterThan(s115.layout.persistentAreaPx);
  });
});
