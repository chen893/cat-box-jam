import type { AudioPlatformAdapter } from '@goose-extract/audio';
import type {
  OffscreenCanvasLike,
  RenderPlatformAdapter,
  ViewportMetrics,
} from '@goose-extract/render';
import type { StorageAdapter } from '@goose-extract/session';

export interface WxCanvas extends OffscreenCanvasLike {
  getContext(contextId: '2d'): CanvasRenderingContext2D | null;
  getContext(contextId: 'webgl' | 'webgl2', attrs?: Record<string, unknown>): unknown;
  getContext(contextId: string, attrs?: Record<string, unknown>): unknown;
}

export interface WxTouch {
  readonly identifier: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly pageX?: number;
  readonly pageY?: number;
}

export interface WxTouchEvent {
  readonly touches: readonly WxTouch[];
  readonly changedTouches: readonly WxTouch[];
  readonly timeStamp?: number;
}

export interface WxSystemInfo {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio: number;
}

export interface WxMenuButtonRect {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly right: number;
  readonly bottom: number;
}

export interface WxWindowResizeEvent {
  readonly windowWidth: number;
  readonly windowHeight: number;
}

export interface WxImageLike {
  src: string;
  width?: number;
  height?: number;
  onload?: (() => void) | null;
  onerror?: ((err?: unknown) => void) | null;
}

export interface WxInnerAudioContext {
  src: string;
  loop: boolean;
  volume: number;
  autoplay?: boolean;
  play(): void;
  pause(): void;
  stop(): void;
  destroy?(): void;
  onError?(cb: (err?: unknown) => void): void;
}

export interface WxMusicTrackHandle {
  play(): void;
  pause(): void;
  stop(): void;
  setLoop(loop: boolean): void;
  setVolume(volume: number): void;
  dispose(): void;
}

export type WxRenderPlatformAdapter = RenderPlatformAdapter & {
  nowWallMs(): number;
  loadImage?(src: string, onLoad: (img: unknown) => void): void;
};

export type WxAudioPlatformAdapter = AudioPlatformAdapter & {
  createMusicTrack(url: string): WxMusicTrackHandle | null;
};

export interface WxMinigameApi {
  createCanvas(): WxCanvas;
  createImage?(): WxImageLike;
  getSystemInfoSync(): WxSystemInfo;
  getMenuButtonBoundingClientRect?(): WxMenuButtonRect | null;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, data: string): void;
  createWebAudioContext?(): AudioContext | null;
  createInnerAudioContext?(): WxInnerAudioContext | null;
  onTouchStart(listener: (event: WxTouchEvent) => void): void;
  onTouchMove(listener: (event: WxTouchEvent) => void): void;
  onTouchEnd(listener: (event: WxTouchEvent) => void): void;
  onTouchCancel(listener: (event: WxTouchEvent) => void): void;
  offTouchStart?(listener: (event: WxTouchEvent) => void): void;
  offTouchMove?(listener: (event: WxTouchEvent) => void): void;
  offTouchEnd?(listener: (event: WxTouchEvent) => void): void;
  offTouchCancel?(listener: (event: WxTouchEvent) => void): void;
  onHide(listener: () => void): void;
  onShow(listener: () => void): void;
  offHide?(listener: () => void): void;
  offShow?(listener: () => void): void;
  onWindowResize?(listener: (event: WxWindowResizeEvent) => void): void;
  offWindowResize?(listener: (event: WxWindowResizeEvent) => void): void;
  onAudioInterruptionBegin?(listener: () => void): void;
  onAudioInterruptionEnd?(listener: () => void): void;
  offAudioInterruptionBegin?(listener: () => void): void;
  offAudioInterruptionEnd?(listener: () => void): void;
  requestAnimationFrame?(callback: (time: number) => void): number;
  cancelAnimationFrame?(id: number): void;
}

export interface SafeButtonRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface CapsuleSafeInsets {
  readonly safeTop: number;
  readonly safeRight: number;
  readonly mapRect: SafeButtonRect;
  readonly muteRect: SafeButtonRect;
  readonly pauseRect: SafeButtonRect;
  readonly menuRect: WxMenuButtonRect | null;
  readonly minGapToCapsule: number;
}

const TOP_ACTION_BTN_SIZE = 36;
const TOP_ACTION_BTN_GAP = 8;
const CAPSULE_MIN_SAFE_GAP = 10; // Strictly >= 8px hard contract (M4)
const EDGE_MARGIN = 10;

function nowMs(): number {
  const g = globalThis as Record<string, unknown>;
  const perf = g['performance'] as { now?: () => number } | undefined;
  if (perf && typeof perf.now === 'function') {
    return perf.now();
  }
  return Date.now();
}

function rectSeparationGap(a: SafeButtonRect, b: WxMenuButtonRect): number {
  const aRight = a.x + a.w;
  const aBottom = a.y + a.h;
  const dx = Math.max(0, b.left - aRight, a.x - b.right);
  const dy = Math.max(0, b.top - aBottom, a.y - b.bottom);
  if (dx === 0 && dy === 0) {
    return 0;
  }
  return Math.hypot(dx, dy);
}

/**
 * LL-015 Storage Adapter for WeChat MiniGame:
 * - Returns null ONLY when getStorageSync yields '', undefined, or null (absent key).
 * - Any exception thrown by wx.getStorageSync / wx.setStorageSync propagates untouched
 *   so GooseSessionController enters read-only lock without wiping save data.
 */
export function createWxStorageAdapter(wxApi: WxMinigameApi): StorageAdapter {
  return {
    read(key: string): string | null {
      const value = wxApi.getStorageSync(key);
      if (value === '' || value === undefined || value === null) {
        return null;
      }
      if (typeof value === 'string') {
        return value;
      }
      throw new Error('Unexpected non-string value returned by wx.getStorageSync');
    },
    write(key: string, value: string): void {
      wxApi.setStorageSync(key, value);
    },
  };
}

export function createWxRenderPlatform(wxApi: WxMinigameApi): WxRenderPlatformAdapter {
  return {
    createOffscreenCanvas(width: number, height: number): OffscreenCanvasLike {
      const canvas = wxApi.createCanvas();
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
      return canvas;
    },
    getViewportMetrics(): ViewportMetrics {
      const info = wxApi.getSystemInfoSync();
      const width = Math.max(1, info.windowWidth || info.screenWidth || 844);
      const height = Math.max(1, info.windowHeight || info.screenHeight || 390);
      const dpr = Math.max(1, Math.min(info.pixelRatio || 1, 2));
      return {
        width,
        height,
        dpr,
        offsetLeft: 0,
        offsetTop: 0,
      };
    },
    now(): number {
      return nowMs();
    },
    nowWallMs(): number {
      return Date.now();
    },
    loadImage(src: string, onLoad: (img: unknown) => void): void {
      if (typeof wxApi.createImage !== 'function') {
        return;
      }
      try {
        const img = wxApi.createImage();
        if (!img) return;
        img.onload = () => {
          onLoad(img);
        };
        img.onerror = () => {
          // Graceful skip if emblem asset is unavailable
        };
        img.src = src;
      } catch {
        // Graceful skip on restricted MiniGame hosts
      }
    },
  };
}

export function createWxAudioPlatform(wxApi: WxMinigameApi): WxAudioPlatformAdapter {
  return {
    createAudioContext(_sampleRate: number): AudioContext | null {
      if (typeof wxApi.createWebAudioContext !== 'function') {
        return null;
      }
      try {
        return wxApi.createWebAudioContext() ?? null;
      } catch {
        return null;
      }
    },
    onVisibilityChange(listener: (hidden: boolean) => void): () => void {
      let active = true;
      const handleHide = (): void => {
        if (active) listener(true);
      };
      const handleShow = (): void => {
        if (active) listener(false);
      };
      wxApi.onHide(handleHide);
      wxApi.onShow(handleShow);
      return () => {
        active = false;
        wxApi.offHide?.(handleHide);
        wxApi.offShow?.(handleShow);
      };
    },
    onAudioInterruption(listener: (interrupted: boolean) => void): () => void {
      let active = true;
      const handleBegin = (): void => {
        if (active) listener(true);
      };
      const handleEnd = (): void => {
        if (active) listener(false);
      };
      wxApi.onAudioInterruptionBegin?.(handleBegin);
      wxApi.onAudioInterruptionEnd?.(handleEnd);
      return () => {
        active = false;
        wxApi.offAudioInterruptionBegin?.(handleBegin);
        wxApi.offAudioInterruptionEnd?.(handleEnd);
      };
    },
    createMusicTrack(url: string): WxMusicTrackHandle | null {
      if (typeof wxApi.createInnerAudioContext !== 'function') {
        return null;
      }
      try {
        const inner = wxApi.createInnerAudioContext();
        if (!inner) return null;
        inner.src = url;
        inner.onError?.(() => {
          // Gracefully swallow playback/decode errors on MiniGame host
        });
        return {
          play(): void {
            try {
              inner.play();
            } catch {
              // Ignore restricted playback errors
            }
          },
          pause(): void {
            try {
              inner.pause();
            } catch {
              // Ignore pause errors
            }
          },
          stop(): void {
            try {
              inner.stop();
            } catch {
              // Ignore stop errors
            }
          },
          setLoop(loop: boolean): void {
            inner.loop = loop;
          },
          setVolume(volume: number): void {
            inner.volume = Math.max(0, Math.min(1, volume));
          },
          dispose(): void {
            try {
              inner.stop();
              inner.destroy?.();
            } catch {
              // Ignore disposal errors
            }
          },
        };
      } catch {
        return null;
      }
    },
  };
}

/**
 * Computes top-right safe coordinates for the 36x36 map, mute & pause icon buttons
 * so all three maintain >= 8px clearance with zero overlap against the native WeChat capsule.
 */
export function computeCapsuleSafeInsets(
  screenWidth: number,
  screenHeight: number,
  menuRect?: WxMenuButtonRect | null,
): CapsuleSafeInsets {
  const safeW = Math.max(320, Math.floor(screenWidth));
  const safeH = Math.max(240, Math.floor(screenHeight));
  const btn = TOP_ACTION_BTN_SIZE;
  const tripleWidth = btn * 3 + TOP_ACTION_BTN_GAP * 2;

  const hasValidCapsule =
    menuRect !== undefined &&
    menuRect !== null &&
    Number.isFinite(menuRect.left) &&
    Number.isFinite(menuRect.top) &&
    Number.isFinite(menuRect.width) &&
    Number.isFinite(menuRect.height) &&
    menuRect.width > 0 &&
    menuRect.height > 0;

  if (!hasValidCapsule) {
    const rightEdge = safeW - EDGE_MARGIN;
    const y = EDGE_MARGIN;
    const pauseRect: SafeButtonRect = { x: rightEdge - btn, y, w: btn, h: btn };
    const muteRect: SafeButtonRect = {
      x: pauseRect.x - TOP_ACTION_BTN_GAP - btn,
      y,
      w: btn,
      h: btn,
    };
    const mapRect: SafeButtonRect = {
      x: muteRect.x - TOP_ACTION_BTN_GAP - btn,
      y,
      w: btn,
      h: btn,
    };
    return {
      safeTop: y,
      safeRight: EDGE_MARGIN,
      mapRect,
      muteRect,
      pauseRect,
      menuRect: null,
      minGapToCapsule: Number.POSITIVE_INFINITY,
    };
  }

  const normalizedMenu: WxMenuButtonRect = {
    left: menuRect.left,
    top: menuRect.top,
    width: menuRect.width,
    height: menuRect.height,
    right:
      Number.isFinite(menuRect.right) && menuRect.right > menuRect.left
        ? menuRect.right
        : menuRect.left + menuRect.width,
    bottom:
      Number.isFinite(menuRect.bottom) && menuRect.bottom > menuRect.top
        ? menuRect.bottom
        : menuRect.top + menuRect.height,
  };

  // Prefer placing the three 36x36 icon buttons (map | mute | pause) horizontally to the left
  // of the native capsule with at least CAPSULE_MIN_SAFE_GAP (10px >= 8px) clearance.
  const leftAnchorRightEdge = Math.floor(normalizedMenu.left - CAPSULE_MIN_SAFE_GAP);
  const alignedTop = Math.max(
    8,
    Math.min(
      safeH - btn - EDGE_MARGIN,
      Math.round(normalizedMenu.top + (normalizedMenu.height - btn) * 0.5),
    ),
  );

  let pauseRect: SafeButtonRect;
  let muteRect: SafeButtonRect;
  let mapRect: SafeButtonRect;
  let safeRight: number;
  let safeTop: number;

  if (leftAnchorRightEdge - tripleWidth >= EDGE_MARGIN) {
    pauseRect = {
      x: leftAnchorRightEdge - btn,
      y: alignedTop,
      w: btn,
      h: btn,
    };
    muteRect = {
      x: pauseRect.x - TOP_ACTION_BTN_GAP - btn,
      y: alignedTop,
      w: btn,
      h: btn,
    };
    mapRect = {
      x: muteRect.x - TOP_ACTION_BTN_GAP - btn,
      y: alignedTop,
      w: btn,
      h: btn,
    };
    safeRight = Math.max(EDGE_MARGIN, safeW - leftAnchorRightEdge);
    safeTop = alignedTop;
  } else {
    // Fallback for narrow viewports where capsule occupies most of the top-right bar:
    // drop below capsule bottom by CAPSULE_MIN_SAFE_GAP.
    const belowY = Math.min(
      safeH - btn - EDGE_MARGIN,
      Math.ceil(normalizedMenu.bottom + CAPSULE_MIN_SAFE_GAP),
    );
    const rightEdge = safeW - EDGE_MARGIN;
    pauseRect = { x: rightEdge - btn, y: belowY, w: btn, h: btn };
    muteRect = {
      x: pauseRect.x - TOP_ACTION_BTN_GAP - btn,
      y: belowY,
      w: btn,
      h: btn,
    };
    mapRect = {
      x: muteRect.x - TOP_ACTION_BTN_GAP - btn,
      y: belowY,
      w: btn,
      h: btn,
    };
    safeRight = EDGE_MARGIN;
    safeTop = belowY;
  }

  const gapPause = rectSeparationGap(pauseRect, normalizedMenu);
  const gapMute = rectSeparationGap(muteRect, normalizedMenu);
  const gapMap = rectSeparationGap(mapRect, normalizedMenu);
  const minGapToCapsule = Math.min(gapPause, gapMute, gapMap);

  return {
    safeTop,
    safeRight,
    mapRect,
    muteRect,
    pauseRect,
    menuRect: normalizedMenu,
    minGapToCapsule,
  };
}
