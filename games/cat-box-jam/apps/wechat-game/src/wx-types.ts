import type { CanvasLike } from '@cat-box-jam/render';

export interface WxCanvas extends CanvasLike {
  toTempFilePath?(opts: {
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    destWidth?: number;
    destHeight?: number;
    fileType?: 'png' | 'jpg';
    success?: (res: { tempFilePath: string }) => void;
    fail?: (err: unknown) => void;
  }): void;
}

export interface WxRewardedVideoAd {
  load(): Promise<void>;
  show(): Promise<void>;
  onClose(cb: (res?: { isEnded?: boolean }) => void): void;
  offClose?(cb: (res?: { isEnded?: boolean }) => void): void;
  onError(cb: (err: unknown) => void): void;
  offError?(cb: (err: unknown) => void): void;
}

export interface WxWebAudioContext {
  state?: string;
  currentTime: number;
  sampleRate: number;
  destination: unknown;
  resume?: () => Promise<void>;
  suspend?: () => Promise<void>;
  close?: () => Promise<void>;
  createGain?: () => {
    gain: {
      value: number;
      setValueAtTime: (v: number, t: number) => void;
      linearRampToValueAtTime: (v: number, t: number) => void;
      exponentialRampToValueAtTime: (v: number, t: number) => void;
    };
    connect: (dest: unknown) => void;
    disconnect?: () => void;
  };
  createOscillator?: () => {
    type: string;
    frequency: {
      setValueAtTime: (v: number, t: number) => void;
      exponentialRampToValueAtTime: (v: number, t: number) => void;
    };
    connect: (dest: unknown) => void;
    start: (t?: number) => void;
    stop: (t?: number) => void;
  };
  createBiquadFilter?: () => {
    type: string;
    frequency: { setValueAtTime: (v: number, t: number) => void };
    Q: { setValueAtTime: (v: number, t: number) => void };
    connect: (dest: unknown) => void;
  };
}

export interface WxShareAppMessagePayload {
  title: string;
  imageUrl?: string;
  query?: string;
}

export interface WxShowShareMenuOptions {
  withShareTicket?: boolean;
  menus?: Array<'shareAppMessage' | 'shareTimeline'>;
  success?: () => void;
  fail?: (err: unknown) => void;
}

export interface WxImage {
  src: string;
  width: number;
  height: number;
  onload?: () => void;
  onerror?: (err?: unknown) => void;
}

export interface WxInnerAudioContext {
  src: string;
  loop: boolean;
  volume: number;
  paused?: boolean;
  playbackRate?: number;
  play(): void;
  pause(): void;
  stop(): void;
  seek?(position: number): void;
  destroy(): void;
  onPlay?(cb: () => void): void;
  onPause?(cb: () => void): void;
  onStop?(cb: () => void): void;
  onEnded?(cb: () => void): void;
  onError?(cb: (err: unknown) => void): void;
}

export interface WxTouchEvent {
  touches: Array<{ clientX: number; clientY: number }>;
  changedTouches?: Array<{ clientX: number; clientY: number }>;
}

export interface WxUpdateManager {
  onCheckForUpdate?(cb: (res: { hasUpdate: boolean }) => void): void;
  onUpdateReady(cb: () => void): void;
  onUpdateFailed?(cb: () => void): void;
  applyUpdate(): void;
}

export interface WxRealtimeLogManager {
  info?(...args: unknown[]): void;
  warn?(...args: unknown[]): void;
  error(...args: unknown[]): void;
}

export interface WxShowModalOptions {
  title?: string;
  content: string;
  showCancel?: boolean;
  cancelText?: string;
  confirmText?: string;
  success?: (res: { confirm?: boolean; cancel?: boolean }) => void;
  fail?: (err: unknown) => void;
}

export interface WxGameGlobal {
  createCanvas(): WxCanvas;
  createImage?(): WxImage;
  createInnerAudioContext?(): WxInnerAudioContext;
  getWindowInfo?: () => {
    windowWidth: number;
    windowHeight: number;
    pixelRatio: number;
    safeArea?: { top?: number; bottom?: number };
  };
  getSystemInfoSync(): {
    windowWidth: number;
    windowHeight: number;
    pixelRatio: number;
    statusBarHeight?: number;
    safeArea?: { top?: number; bottom?: number };
  };
  getMenuButtonBoundingClientRect?: () => {
    top: number;
    bottom: number;
    left: number;
    right: number;
    height: number;
  };
  getStorage(opts: {
    key: string;
    success?: (res: { data: unknown }) => void;
    fail?: (err: unknown) => void;
  }): void;
  setStorage(opts: {
    key: string;
    data: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }): void;
  vibrateShort?(opts?: { type?: 'light' | 'medium' | 'heavy' }): void;
  onTouchStart(cb: (e: WxTouchEvent) => void): void;
  onTouchMove?(cb: (e: WxTouchEvent) => void): void;
  onTouchEnd?(cb: (e: WxTouchEvent) => void): void;
  onTouchCancel?(cb: (e: WxTouchEvent) => void): void;
  onShow?(cb: (res?: { query?: Record<string, string> }) => void): void;
  onHide?(cb: () => void): void;
  onAudioInterruptionBegin?(cb: () => void): void;
  offAudioInterruptionBegin?(cb: () => void): void;
  onAudioInterruptionEnd?(cb: () => void): void;
  offAudioInterruptionEnd?(cb: () => void): void;
  createRewardedVideoAd?(opts: { adUnitId: string }): WxRewardedVideoAd;
  createWebAudioContext?(): WxWebAudioContext;
  previewImage?(opts: {
    urls: string[];
    current?: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }): void;
  showShareImageMenu?(opts: {
    path: string;
    needShowEntrance?: boolean;
    entrancePath?: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }): void;
  showToast?(opts: { title: string; icon?: 'none' | 'success' }): void;
  showModal?(opts: WxShowModalOptions): void;
  showShareMenu?(opts?: WxShowShareMenuOptions): void;
  onShareAppMessage?(cb: () => WxShareAppMessagePayload): void;
  onShareTimeline?(cb: () => WxShareAppMessagePayload): void;
  shareAppMessage?(opts: WxShareAppMessagePayload): void;
  getLaunchOptionsSync?(): { query?: Record<string, string> };
  getUpdateManager?(): WxUpdateManager;
  getRealtimeLogManager?(): WxRealtimeLogManager;
  onError?(cb: (err: string | { message?: string; stack?: string }) => void): void;
  offError?(cb: (err: string | { message?: string; stack?: string }) => void): void;
  onUnhandledRejection?(cb: (res: { reason: unknown }) => void): void;
  offUnhandledRejection?(cb: (res: { reason: unknown }) => void): void;
  onMemoryWarning?(cb: (res?: { level?: number }) => void): void;
  offMemoryWarning?(cb: (res?: { level?: number }) => void): void;
  triggerGC?(): void;
}

declare global {
  const wx: WxGameGlobal | undefined;
  function requestAnimationFrame(cb: (time: number) => void): number;
  function cancelAnimationFrame(id: number): void;
}
