import type { AudioPlatformAdapter } from '@goose-extract/audio';
import type {
  OffscreenCanvasLike,
  RenderPlatformAdapter,
  ViewportMetrics,
} from '@goose-extract/render';
import type { StorageAdapter } from '@goose-extract/session';

declare const GameGlobal: Record<string, unknown> | undefined;

export type WxCanvasEventListener = (...args: unknown[]) => void;

export interface WxCanvasEventObjectListener {
  handleEvent(...args: unknown[]): void;
}

export interface WxCanvasEventLike {
  readonly type: string;
  readonly defaultPrevented?: boolean;
  preventDefault?(): void;
  [key: string]: unknown;
}

export interface WxCanvasLike {
  width: number;
  height: number;
  addEventListener?(
    type: string,
    listener: WxCanvasEventListener | WxCanvasEventObjectListener | null,
    options?: unknown,
  ): void;
  removeEventListener?(
    type: string,
    listener: WxCanvasEventListener | WxCanvasEventObjectListener | null,
    options?: unknown,
  ): void;
  dispatchEvent?(event: WxCanvasEventLike): boolean;
}

export interface WxCanvas extends OffscreenCanvasLike, WxCanvasLike {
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

export interface WxSafeAreaRect {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly width?: number;
  readonly height?: number;
}

export interface SafeAreaInsets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const ZERO_SAFE_AREA_INSETS: SafeAreaInsets = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

export interface WxSystemInfo {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio: number;
  readonly safeArea?: WxSafeAreaRect | null;
}

export interface WxWindowInfo {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly screenWidth?: number;
  readonly screenHeight?: number;
  readonly pixelRatio?: number;
  readonly safeArea?: WxSafeAreaRect | null;
}

export interface WxDeviceInfo {
  readonly platform?: string;
  readonly system?: string;
  readonly brand?: string;
  readonly model?: string;
  readonly benchmarkLevel?: number;
}

export interface WxRealtimeLogManager {
  error(...args: unknown[]): void;
  warn?(...args: unknown[]): void;
  info?(...args: unknown[]): void;
}

export interface WxUpdateCheckResult {
  readonly hasUpdate: boolean;
}

export interface WxUpdateManager {
  onCheckForUpdate?(callback: (res: WxUpdateCheckResult) => void): void;
  onUpdateReady(callback: () => void): void;
  onUpdateFailed?(callback: (err?: unknown) => void): void;
  applyUpdate(): void;
}

export interface WxMemoryWarningResult {
  readonly level?: number;
}

export interface WxUnhandledRejectionResult {
  readonly reason?: unknown;
  readonly promise?: Promise<unknown>;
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

export type WxShareMenuType = 'shareAppMessage' | 'shareTimeline';

export interface WxShowShareMenuOption {
  readonly menus?: readonly WxShareMenuType[];
}

export interface WxShareAppMessagePayload {
  readonly title: string;
}

export interface WxShareTimelinePayload {
  readonly title: string;
}

export interface WxMinigameApi {
  createCanvas(): WxCanvas;
  createImage?(): WxImageLike;
  getSystemInfoSync?(): WxSystemInfo;
  getWindowInfo?(): WxWindowInfo;
  getDeviceInfo?(): WxDeviceInfo;
  getMenuButtonBoundingClientRect?(): WxMenuButtonRect | null;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, data: string): void;
  createWebAudioContext?(): AudioContext | null;
  createInnerAudioContext?(): WxInnerAudioContext | null;
  showShareMenu?(option?: WxShowShareMenuOption): void;
  onShareAppMessage?(callback: () => WxShareAppMessagePayload): void;
  offShareAppMessage?(callback: () => WxShareAppMessagePayload): void;
  onShareTimeline?(callback: () => WxShareTimelinePayload): void;
  offShareTimeline?(callback: () => WxShareTimelinePayload): void;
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
  getRealtimeLogManager?(): WxRealtimeLogManager | null;
  getUpdateManager?(): WxUpdateManager | null;
  onMemoryWarning?(listener: (res?: WxMemoryWarningResult) => void): void;
  offMemoryWarning?(listener: (res?: WxMemoryWarningResult) => void): void;
  triggerGC?(): void;
  onError?(listener: (error: unknown) => void): void;
  offError?(listener: (error: unknown) => void): void;
  onUnhandledRejection?(listener: (res: WxUnhandledRejectionResult) => void): void;
  offUnhandledRejection?(listener: (res: WxUnhandledRejectionResult) => void): void;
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

export function resolveWxGlobalRoot(): Record<string, unknown> | undefined {
  return typeof globalThis !== 'undefined'
    ? (globalThis as Record<string, unknown>)
    : typeof GameGlobal !== 'undefined'
      ? GameGlobal
      : undefined;
}

function nowMs(): number {
  const g = resolveWxGlobalRoot();
  const perf = g ? (g['performance'] as { now?: () => number } | undefined) : undefined;
  if (perf && typeof perf.now === 'function') {
    return perf.now();
  }
  return Date.now();
}

export type WxShimmedCanvas<T extends WxCanvasLike> = T & Required<Pick<WxCanvasLike, 'addEventListener' | 'removeEventListener' | 'dispatchEvent'>>;

export function ensureWxCanvasEventShim<T extends WxCanvasLike>(canvas: T): WxShimmedCanvas<T> {
  const hasAdd = typeof canvas.addEventListener === 'function';
  const hasRemove = typeof canvas.removeEventListener === 'function';
  const hasDispatch = typeof canvas.dispatchEvent === 'function';
  if (hasAdd && hasRemove && hasDispatch) {
    return canvas as WxShimmedCanvas<T>;
  }

  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const objectListeners = new WeakMap<WxCanvasEventObjectListener, (...args: unknown[]) => void>();

  const toCallback = (
    listener: WxCanvasEventListener | WxCanvasEventObjectListener | null | undefined,
    createIfMissing: boolean,
  ): ((...args: unknown[]) => void) | null => {
    if (!listener) return null;
    if (typeof listener === 'function') return listener;
    if (typeof listener === 'object' && typeof listener.handleEvent === 'function') {
      const existing = objectListeners.get(listener);
      if (existing) return existing;
      if (!createIfMissing) return null;
      const wrapped = (...args: unknown[]): void => {
        listener.handleEvent(...args);
      };
      objectListeners.set(listener, wrapped);
      return wrapped;
    }
    return null;
  };

  if (!hasAdd) {
    Object.defineProperty(canvas, 'addEventListener', {
      configurable: true,
      writable: true,
      value(
        type: string,
        listener: WxCanvasEventListener | WxCanvasEventObjectListener | null,
      ): void {
        if (typeof type !== 'string' || type.length === 0) return;
        const cb = toCallback(listener, true);
        if (!cb) return;
        let bucket = listeners.get(type);
        if (!bucket) {
          bucket = new Set<(...args: unknown[]) => void>();
          listeners.set(type, bucket);
        }
        bucket.add(cb);
      },
    });
  }

  if (!hasRemove) {
    Object.defineProperty(canvas, 'removeEventListener', {
      configurable: true,
      writable: true,
      value(
        type: string,
        listener: WxCanvasEventListener | WxCanvasEventObjectListener | null,
      ): void {
        if (typeof type !== 'string' || type.length === 0) return;
        const cb = toCallback(listener, false);
        if (!cb) return;
        const bucket = listeners.get(type);
        if (!bucket) return;
        bucket.delete(cb);
        if (bucket.size === 0) {
          listeners.delete(type);
        }
      },
    });
  }

  if (!hasDispatch) {
    Object.defineProperty(canvas, 'dispatchEvent', {
      configurable: true,
      writable: true,
      value(event: WxCanvasEventLike): boolean {
        if (!event || typeof event.type !== 'string') return true;
        const bucket = listeners.get(event.type);
        if (bucket && bucket.size > 0) {
          const snapshot = Array.from(bucket);
          for (let i = 0; i < snapshot.length; i += 1) {
            snapshot[i]!(event);
          }
        }
        return event.defaultPrevented !== true;
      },
    });
  }

  return canvas as WxShimmedCanvas<T>;
}

export function ensureWxGlobalAnimationShim(wxApi?: WxMinigameApi): void {
  const root = resolveWxGlobalRoot();
  if (!root) return;
  const fallbackRaf = (cb: (time: number) => void): number =>
    typeof wxApi?.requestAnimationFrame === 'function' ? wxApi.requestAnimationFrame(cb) : 0;
  const fallbackCancel = (id: number): void => {
    if (typeof wxApi?.cancelAnimationFrame === 'function') {
      wxApi.cancelAnimationFrame(id);
    }
  };
  if (root['self'] === undefined || root['self'] === null) {
    root['self'] = {
      requestAnimationFrame: fallbackRaf,
      cancelAnimationFrame: fallbackCancel,
    };
    return;
  }
  if (typeof root['self'] === 'object') {
    const target = root['self'] as Record<string, unknown>;
    if (typeof target['requestAnimationFrame'] !== 'function') {
      target['requestAnimationFrame'] = fallbackRaf;
    }
    if (typeof target['cancelAnimationFrame'] !== 'function') {
      target['cancelAnimationFrame'] = fallbackCancel;
    }
  }
}

export interface WxResolvedEnvInfo {
  readonly windowWidth: number;
  readonly windowHeight: number;
  readonly screenWidth: number;
  readonly screenHeight: number;
  readonly pixelRatio: number;
  readonly safeArea: SafeAreaInsets;
  readonly platform?: string;
  readonly benchmarkLevel?: number;
}

export function resolveSafeAreaInsets(
  windowWidth: number,
  windowHeight: number,
  safeArea?: WxSafeAreaRect | null,
): SafeAreaInsets {
  if (
    !safeArea ||
    !Number.isFinite(safeArea.left) ||
    !Number.isFinite(safeArea.right) ||
    !Number.isFinite(safeArea.top) ||
    !Number.isFinite(safeArea.bottom) ||
    safeArea.right <= safeArea.left ||
    safeArea.bottom <= safeArea.top
  ) {
    return ZERO_SAFE_AREA_INSETS;
  }
  const safeW = Math.max(1, windowWidth);
  const safeH = Math.max(1, windowHeight);
  const maxHorizontal = Math.min(96, Math.floor(safeW * 0.2));
  const maxVertical = Math.min(48, Math.floor(safeH * 0.15));
  const left = Math.max(0, Math.min(maxHorizontal, Math.round(safeArea.left)));
  const right = Math.max(0, Math.min(maxHorizontal, Math.round(safeW - safeArea.right)));
  const top = Math.max(0, Math.min(maxVertical, Math.round(safeArea.top)));
  const bottom = Math.max(0, Math.min(maxVertical, Math.round(safeH - safeArea.bottom)));
  if (left === 0 && right === 0 && top === 0 && bottom === 0) {
    return ZERO_SAFE_AREA_INSETS;
  }
  return { top, right, bottom, left };
}

export function readWxEnvInfo(wxApi: WxMinigameApi): WxResolvedEnvInfo {
  let winInfo: WxWindowInfo | null = null;
  let devInfo: WxDeviceInfo | null = null;

  if (typeof wxApi.getWindowInfo === 'function') {
    try {
      winInfo = wxApi.getWindowInfo() ?? null;
    } catch {
      winInfo = null;
    }
  }
  if (typeof wxApi.getDeviceInfo === 'function') {
    try {
      devInfo = wxApi.getDeviceInfo() ?? null;
    } catch {
      devInfo = null;
    }
  }

  const hasValidWin =
    winInfo !== null &&
    ((typeof winInfo.windowWidth === 'number' && winInfo.windowWidth > 0) ||
      (typeof winInfo.screenWidth === 'number' && winInfo.screenWidth > 0)) &&
    ((typeof winInfo.windowHeight === 'number' && winInfo.windowHeight > 0) ||
      (typeof winInfo.screenHeight === 'number' && winInfo.screenHeight > 0));

  if (hasValidWin && winInfo !== null) {
    const width = Math.max(1, winInfo.windowWidth || winInfo.screenWidth || 844);
    const height = Math.max(1, winInfo.windowHeight || winInfo.screenHeight || 390);
    const dpr =
      typeof winInfo.pixelRatio === 'number' && winInfo.pixelRatio > 0 ? winInfo.pixelRatio : 1;
    return {
      windowWidth: width,
      windowHeight: height,
      screenWidth: Math.max(1, winInfo.screenWidth || width),
      screenHeight: Math.max(1, winInfo.screenHeight || height),
      pixelRatio: dpr,
      safeArea: resolveSafeAreaInsets(width, height, winInfo.safeArea),
      platform: devInfo?.platform,
      benchmarkLevel: devInfo?.benchmarkLevel,
    };
  }

  let sysInfo: WxSystemInfo | null = null;
  if (typeof wxApi.getSystemInfoSync === 'function') {
    try {
      sysInfo = wxApi.getSystemInfoSync() ?? null;
    } catch {
      sysInfo = null;
    }
  }

  const width = Math.max(1, sysInfo?.windowWidth || sysInfo?.screenWidth || 844);
  const height = Math.max(1, sysInfo?.windowHeight || sysInfo?.screenHeight || 390);
  return {
    windowWidth: width,
    windowHeight: height,
    screenWidth: Math.max(1, sysInfo?.screenWidth || width),
    screenHeight: Math.max(1, sysInfo?.screenHeight || height),
    pixelRatio: sysInfo?.pixelRatio || 1,
    safeArea: resolveSafeAreaInsets(width, height, sysInfo?.safeArea),
    platform: devInfo?.platform,
    benchmarkLevel: devInfo?.benchmarkLevel,
  };
}

function formatWxErrorDetail(err: unknown): string {
  if (err instanceof Error) {
    return err.stack ? `${err.name}: ${err.message}\n${err.stack}` : `${err.name}: ${err.message}`;
  }
  if (typeof err === 'string') {
    return err;
  }
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

export function logWxRuntimeError(
  wxApi: WxMinigameApi | undefined,
  source: string,
  err: unknown,
): void {
  if (!wxApi || typeof wxApi.getRealtimeLogManager !== 'function') {
    return;
  }
  try {
    const logger = wxApi.getRealtimeLogManager();
    logger?.error(`[goose-extract:${source}]`, formatWxErrorDetail(err));
  } catch {}
}

export interface WxRuntimeMonitorOptions {
  readonly isInRaid?: () => boolean;
}

export class WxRuntimeMonitors {
  private readonly wxApi: WxMinigameApi;
  private readonly isInRaidFn: () => boolean;
  private readonly updateManager: WxUpdateManager | null;
  private readonly errorListener: (err: unknown) => void;
  private readonly rejectionListener: (res: WxUnhandledRejectionResult) => void;
  private readonly memoryWarningListener: (res?: WxMemoryWarningResult) => void;
  private updateReady = false;
  private disposed = false;

  constructor(wxApi: WxMinigameApi, options: WxRuntimeMonitorOptions = {}) {
    this.wxApi = wxApi;
    this.isInRaidFn = options.isInRaid ?? (() => false);

    this.errorListener = (err: unknown): void => {
      if (this.disposed) return;
      this.reportError('wx.onError', err);
    };
    this.rejectionListener = (res: WxUnhandledRejectionResult): void => {
      if (this.disposed) return;
      this.reportError('wx.onUnhandledRejection', res ? res.reason ?? res : res);
    };
    this.memoryWarningListener = (): void => {
      if (this.disposed) return;
      try {
        this.wxApi.triggerGC?.();
      } catch (err) {
        this.reportError('wx.triggerGC', err);
      }
    };

    wxApi.onError?.(this.errorListener);
    wxApi.onUnhandledRejection?.(this.rejectionListener);
    wxApi.onMemoryWarning?.(this.memoryWarningListener);

    let manager: WxUpdateManager | null = null;
    if (typeof wxApi.getUpdateManager === 'function') {
      try {
        manager = wxApi.getUpdateManager() ?? null;
      } catch (err) {
        this.reportError('wx.getUpdateManager', err);
      }
    }
    this.updateManager = manager;

    if (this.updateManager) {
      this.updateManager.onUpdateReady(() => {
        if (this.disposed) return;
        this.updateReady = true;
        this.tryApplyIfSafe(this.isInRaidFn());
      });
      this.updateManager.onUpdateFailed?.((err?: unknown) => {
        if (this.disposed) return;
        this.reportError('wx.onUpdateFailed', err ?? 'update download failed');
      });
    }
  }

  get pendingUpdate(): boolean {
    return this.updateReady;
  }

  reportError(source: string, err: unknown): void {
    if (this.disposed) return;
    logWxRuntimeError(this.wxApi, source, err);
  }

  tryApplyIfSafe(isInRaid: boolean): boolean {
    if (this.disposed || !this.updateReady || !this.updateManager || isInRaid) {
      return false;
    }
    this.updateReady = false;
    try {
      this.updateManager.applyUpdate();
      return true;
    } catch (err) {
      this.reportError('wx.applyUpdate', err);
      return false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wxApi.offError?.(this.errorListener);
    this.wxApi.offUnhandledRejection?.(this.rejectionListener);
    this.wxApi.offMemoryWarning?.(this.memoryWarningListener);
  }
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
      const canvas = ensureWxCanvasEventShim(wxApi.createCanvas());
      canvas.width = Math.max(1, Math.floor(width));
      canvas.height = Math.max(1, Math.floor(height));
      return canvas;
    },
    getViewportMetrics(): ViewportMetrics {
      const info = readWxEnvInfo(wxApi);
      const dpr = Math.max(1, Math.min(info.pixelRatio || 1, 2));
      return {
        width: info.windowWidth,
        height: info.windowHeight,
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

export function registerWxNativeShare(
  wxApi: WxMinigameApi,
  copy: { readonly appMessageTitle: string; readonly timelineTitle: string },
): () => void {
  const onAppMessage = (): WxShareAppMessagePayload => ({
    title: copy.appMessageTitle,
  });
  const onTimeline = (): WxShareTimelinePayload => ({
    title: copy.timelineTitle,
  });

  try {
    wxApi.showShareMenu?.({ menus: ['shareAppMessage', 'shareTimeline'] });
  } catch (err) {
    logWxRuntimeError(wxApi, 'wx.showShareMenu', err);
  }
  try {
    wxApi.onShareAppMessage?.(onAppMessage);
  } catch (err) {
    logWxRuntimeError(wxApi, 'wx.onShareAppMessage', err);
  }
  try {
    wxApi.onShareTimeline?.(onTimeline);
  } catch (err) {
    logWxRuntimeError(wxApi, 'wx.onShareTimeline', err);
  }

  let disposed = false;
  return (): void => {
    if (disposed) return;
    disposed = true;
    try {
      wxApi.offShareAppMessage?.(onAppMessage);
      wxApi.offShareTimeline?.(onTimeline);
    } catch {}
  };
}

export function computeCapsuleSafeInsets(
  screenWidth: number,
  screenHeight: number,
  menuRect?: WxMenuButtonRect | null,
  safeArea: SafeAreaInsets = ZERO_SAFE_AREA_INSETS,
): CapsuleSafeInsets {
  const safeW = Math.max(320, Math.floor(screenWidth));
  const safeH = Math.max(240, Math.floor(screenHeight));
  const btn = TOP_ACTION_BTN_SIZE;
  const tripleWidth = btn * 3 + TOP_ACTION_BTN_GAP * 2;
  const edgeLeft = Math.max(EDGE_MARGIN, safeArea.left + 8);
  const edgeRight = Math.max(EDGE_MARGIN, safeArea.right + 8);
  const edgeTop = Math.max(EDGE_MARGIN, safeArea.top + 8);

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
    const rightEdge = safeW - edgeRight;
    const y = edgeTop;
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
      safeRight: edgeRight,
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

  const leftAnchorRightEdge = Math.min(
    safeW - edgeRight,
    Math.floor(normalizedMenu.left - CAPSULE_MIN_SAFE_GAP),
  );
  const alignedTop = Math.max(
    Math.max(8, safeArea.top + 6),
    Math.min(
      safeH - btn - Math.max(EDGE_MARGIN, safeArea.bottom + 8),
      Math.round(normalizedMenu.top + (normalizedMenu.height - btn) * 0.5),
    ),
  );

  let pauseRect: SafeButtonRect;
  let muteRect: SafeButtonRect;
  let mapRect: SafeButtonRect;
  let safeRight: number;
  let safeTop: number;

  if (leftAnchorRightEdge - tripleWidth >= edgeLeft) {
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
    safeRight = Math.max(edgeRight, safeW - leftAnchorRightEdge);
    safeTop = alignedTop;
  } else {
    const belowY = Math.min(
      safeH - btn - Math.max(EDGE_MARGIN, safeArea.bottom + 8),
      Math.ceil(normalizedMenu.bottom + CAPSULE_MIN_SAFE_GAP),
    );
    const rightEdge = safeW - edgeRight;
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
    safeRight = edgeRight;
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
