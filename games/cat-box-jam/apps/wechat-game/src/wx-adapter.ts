import type { ContainerSkinId } from '@cat-box-jam/core';
import {
  CAT_CARD_HEIGHT,
  CAT_CARD_WIDTH,
  drawCatExpressReceipt,
  drawCatPolaroidCard,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
} from '@cat-box-jam/render';
import type {
  BoardCanvasHost,
  CanvasLike,
  CatPolaroidCardInput,
  ReceiptPosterInput,
} from '@cat-box-jam/render';
import type { EnteredPlopItem, StorageAdapter } from '@cat-box-jam/session';
import type {
  WxCanvas,
  WxGameGlobal,
  WxInnerAudioContext,
  WxRewardedVideoAd,
  WxShareAppMessagePayload,
  WxWebAudioContext,
} from './wx-types.ts';

function isWxStorageNotFoundError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as { errMsg?: unknown }).errMsg === 'string'
        ? String((err as { errMsg: string }).errMsg)
        : '';
  return /data\s*not\s*found|not\s*found|no\s*such\s*key/i.test(msg);
}

export class WxStorageAdapter implements StorageAdapter {
  private readonly api: WxGameGlobal;

  readonly writeScope: object;

  constructor(api: WxGameGlobal) {
    this.api = api;
    this.writeScope = api;
  }

  getItem(key: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      try {
        this.api.getStorage({
          key,
          success: (res) => {
            if (typeof res?.data === 'string') resolve(res.data);
            else reject(new Error('wx_storage_invalid_data'));
          },
          fail: (err) => {
            if (isWxStorageNotFoundError(err)) {
              resolve(null);
            } else {
              reject(err instanceof Error ? err : new Error('wx_storage_read_failed'));
            }
          },
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('wx_storage_read_exception'));
      }
    });
  }

  setItem(key: string, value: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.api.setStorage({
        key,
        data: value,
        success: resolve,
        fail: (err) => reject(err instanceof Error ? err : new Error('wx_storage_write_failed')),
      });
    });
  }
}

export interface WxHostMetrics {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  topSafePx: number;
  bottomSafePx: number;
}

export function readWxHostMetrics(api: WxGameGlobal): WxHostMetrics {
  const win =
    typeof api.getWindowInfo === 'function' ? api.getWindowInfo() : api.getSystemInfoSync();
  const windowWidth = win.windowWidth || 375;
  const windowHeight = win.windowHeight || 667;
  const statusTop =
    'statusBarHeight' in win && typeof win.statusBarHeight === 'number'
      ? win.statusBarHeight
      : undefined;
  let topSafePx: number = win.safeArea?.top ?? statusTop ?? 24;
  try {
    if (typeof api.getMenuButtonBoundingClientRect === 'function') {
      const capsule = api.getMenuButtonBoundingClientRect();
      if (capsule && capsule.bottom > topSafePx) {
        topSafePx = capsule.bottom + 8;
      }
    }
  } catch {
    // ignore capsule query failure
  }
  const safeBottom =
    typeof win.safeArea?.bottom === 'number' && win.safeArea.bottom > 0
      ? Math.max(0, windowHeight - win.safeArea.bottom)
      : 0;
  return {
    windowWidth,
    windowHeight,
    pixelRatio: Math.min(win.pixelRatio || 1, 2),
    topSafePx: Math.round(topSafePx),
    bottomSafePx: Math.min(48, Math.round(safeBottom)),
  };
}

/**
 * 微信小游戏 BoardCanvasHost：
 * 主画布由调用方通过首次 wx.createCanvas() 创建并传入，此处 createOffscreenCanvas 仅用于后续离屏画布；
 * 若宿主异常则安全返回 null，让 BoardRenderer 自动直绘主屏。
 */
export function createWxBoardHost(
  api: WxGameGlobal,
  metrics: WxHostMetrics,
  boardOffsetY: number,
  onForegroundShow?: (query?: Record<string, string>) => void,
  bottomReservedPx = 0
): BoardCanvasHost {
  let hidden = false;
  const listeners = new Set<() => void>();

  api.onHide?.(() => {
    hidden = true;
    for (const cb of listeners) cb();
  });
  api.onShow?.((res) => {
    hidden = false;
    onForegroundShow?.(res?.query);
    for (const cb of listeners) cb();
  });

  return {
    getLogicalSize: () => ({
      width: metrics.windowWidth,
      height: Math.max(1, metrics.windowHeight - boardOffsetY - bottomReservedPx),
    }),
    getDevicePixelRatio: () => metrics.pixelRatio,
    clientToCanvasLogical: (clientX: number, clientY: number) => ({
      x: clientX,
      y: clientY - boardOffsetY,
    }),
    createOffscreenCanvas: (width: number, height: number): CanvasLike | null => {
      try {
        const off = api.createCanvas();
        off.width = width;
        off.height = height;
        return off;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    requestAnimationFrame: (cb) => requestAnimationFrame(cb),
    cancelAnimationFrame: (id) => cancelAnimationFrame(id),
    isHidden: () => hidden,
    onVisibilityChange: (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

export interface WxRewardedVideoResult {
  ended: boolean;
  busy?: boolean;
  error?: string;
}

/**
 * 微信小游戏激励视频管理器：
 * - adInFlight 并发互斥锁，连点绝不并发触发多次广告请求，且结束/取消/异常必定释放；
 * - 按 adUnitId 复用 RewardedVideoAd 单例并支持适时预加载，降低首拉失败率；
 * - 严格仅在 onClose 且 res.isEnded === true 时返回 ended: true，每次结算必清理 offClose/offError。
 */
export class WxRewardedVideoManager {
  private readonly api: WxGameGlobal;
  private readonly adInstances = new Map<string, WxRewardedVideoAd>();
  private readonly preloadedUnits = new Set<string>();
  private adInFlight = false;

  constructor(api: WxGameGlobal) {
    this.api = api;
  }

  isInFlight(): boolean {
    return this.adInFlight;
  }

  private getOrCreateAd(adUnitId: string): WxRewardedVideoAd | null {
    const normalized = adUnitId.trim();
    if (!normalized || typeof this.api.createRewardedVideoAd !== 'function') {
      return null;
    }
    const existing = this.adInstances.get(normalized);
    if (existing) return existing;
    const created = this.api.createRewardedVideoAd({ adUnitId: normalized });
    this.adInstances.set(normalized, created);
    return created;
  }

  preload(adUnitId: string): boolean {
    const normalized = adUnitId.trim();
    if (!normalized || this.adInFlight) return false;
    try {
      const ad = this.getOrCreateAd(normalized);
      if (!ad) return false;
      if (this.preloadedUnits.has(normalized)) return true;
      this.preloadedUnits.add(normalized);
      if (typeof ad.load === 'function') {
        void Promise.resolve(ad.load()).catch(() => {
          this.preloadedUnits.delete(normalized);
        });
      }
      return true;
    } catch {
      this.preloadedUnits.delete(normalized);
      return false;
    }
  }

  show(adUnitId: string): Promise<WxRewardedVideoResult> {
    const normalized = adUnitId.trim();
    if (!normalized || typeof this.api.createRewardedVideoAd !== 'function') {
      return Promise.resolve({ ended: false, error: 'ad_unit_not_configured' });
    }
    if (this.adInFlight) {
      return Promise.resolve({ ended: false, busy: true, error: 'ad_in_flight' });
    }

    this.adInFlight = true;
    return new Promise((resolve) => {
      let ad: WxRewardedVideoAd | null = null;
      let settled = false;

      const onClose = (res?: { isEnded?: boolean }) => {
        finish({ ended: res?.isEnded === true });
      };

      const onErr = () => {
        this.preloadedUnits.delete(normalized);
        finish({ ended: false, error: 'ad_load_or_show_failed' });
      };

      const cleanup = () => {
        if (!ad) return;
        try {
          ad.offClose?.(onClose);
          ad.offError?.(onErr);
        } catch {
          // ignore listener cleanup errors on legacy base libs
        }
      };

      const finish = (result: WxRewardedVideoResult) => {
        if (settled) return;
        settled = true;
        cleanup();
        this.adInFlight = false;
        resolve(result);
      };

      try {
        ad = this.getOrCreateAd(normalized);
        if (!ad) {
          finish({ ended: false, error: 'ad_unit_not_configured' });
          return;
        }
        ad.onClose(onClose);
        ad.onError(onErr);
        this.preloadedUnits.add(normalized);

        const activeAd = ad;
        void Promise.resolve(activeAd.show())
          .catch(() => {
            if (settled) return;
            return Promise.resolve()
              .then(() => activeAd.load())
              .then(() => {
                if (settled) return;
                this.preloadedUnits.add(normalized);
                return activeAd.show();
              });
          })
          .catch(() => {
            onErr();
          });
      } catch {
        this.preloadedUnits.delete(normalized);
        finish({ ended: false, error: 'ad_exception' });
      }
    });
  }
}

/**
 * 启用微信右上角“…”原生转发好友菜单并注册默认分享回调（合规无诱导、基础库缺失时静默降级）
 */
export function setupWxShareMenu(
  api: WxGameGlobal,
  getSharePayload: () => WxShareAppMessagePayload
): { menuEnabled: boolean; callbackRegistered: boolean } {
  let menuEnabled = false;
  let callbackRegistered = false;

  if (typeof api.showShareMenu === 'function') {
    try {
      api.showShareMenu({
        withShareTicket: false,
        menus: ['shareAppMessage'],
      });
      menuEnabled = true;
    } catch {
      menuEnabled = false;
    }
  }

  if (typeof api.onShareAppMessage === 'function') {
    try {
      api.onShareAppMessage(() => getSharePayload());
      callbackRegistered = true;
    } catch {
      callbackRegistered = false;
    }
  }

  return { menuEnabled, callbackRegistered };
}

export interface WxRuntimeGuardsHandle {
  notifyIdle: () => void;
  dispose: () => void;
}

function formatWxRuntimeError(err: unknown): string {
  if (typeof err === 'string') return err;
  if (err instanceof Error) {
    return err.stack ? `${err.message}\n${err.stack}` : err.message;
  }
  if (err && typeof err === 'object') {
    const maybeMsg = (err as { message?: unknown }).message;
    const maybeStack = (err as { stack?: unknown }).stack;
    if (typeof maybeMsg === 'string' || typeof maybeStack === 'string') {
      return [maybeMsg, maybeStack]
        .filter((part): part is string => typeof part === 'string' && part.length > 0)
        .join('\n');
    }
  }
  return String(err);
}

export function logWxRuntimeError(api: WxGameGlobal, tag: string, err: unknown): void {
  try {
    api.getRealtimeLogManager?.().error(tag, formatWxRuntimeError(err));
  } catch {
  }
}

export function setupWxRuntimeGuards(
  api: WxGameGlobal,
  isBusy: () => boolean
): WxRuntimeGuardsHandle {
  let disposed = false;
  let pendingUpdate = false;
  let updatePrompted = false;
  const updateManager = (() => {
    try {
      return api.getUpdateManager?.() ?? null;
    } catch {
      return null;
    }
  })();

  const tryPromptReadyUpdate = (): void => {
    if (disposed || !pendingUpdate || updatePrompted || !updateManager || isBusy()) {
      return;
    }
    updatePrompted = true;
    pendingUpdate = false;
    if (typeof api.showModal !== 'function') {
      return;
    }
    try {
      api.showModal({
        title: '发现新版本',
        content: '新版本已准备就绪，是否立即重启更新？',
        confirmText: '立即更新',
        cancelText: '稍后',
        success: (res) => {
          if (res?.confirm) {
            try {
              updateManager.applyUpdate();
            } catch (err) {
              logWxRuntimeError(api, 'wx_apply_update_failed', err);
            }
          }
        },
      });
    } catch (err) {
      logWxRuntimeError(api, 'wx_update_modal_failed', err);
    }
  };

  if (updateManager) {
    try {
      updateManager.onUpdateReady(() => {
        if (disposed || updatePrompted) return;
        pendingUpdate = true;
        tryPromptReadyUpdate();
      });
      updateManager.onUpdateFailed?.(() => {});
    } catch (err) {
      logWxRuntimeError(api, 'wx_update_hook_failed', err);
    }
  }

  const onErrorCb = (err: string | { message?: string; stack?: string }): void => {
    logWxRuntimeError(api, 'wx_on_error', err);
  };
  const onRejectionCb = (res: { reason: unknown }): void => {
    logWxRuntimeError(api, 'wx_unhandled_rejection', res?.reason);
  };
  const onMemoryCb = (): void => {
    try {
      api.triggerGC?.();
    } catch {
    }
  };

  try {
    api.onError?.(onErrorCb);
  } catch {
  }
  try {
    api.onUnhandledRejection?.(onRejectionCb);
  } catch {
  }
  try {
    api.onMemoryWarning?.(onMemoryCb);
  } catch {
  }

  return {
    notifyIdle: () => {
      tryPromptReadyUpdate();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      pendingUpdate = false;
      try {
        api.offError?.(onErrorCb);
      } catch {
      }
      try {
        api.offUnhandledRejection?.(onRejectionCb);
      } catch {
      }
      try {
        api.offMemoryWarning?.(onMemoryCb);
      } catch {
      }
    },
  };
}

/**
 * 微信小游戏面单导出：在离屏 Canvas 绘制后导出临时 PNG 并保存相册（拒权/失败绝不阻断继续游戏）
 */
export function exportAndSaveWxReceipt(
  api: WxGameGlobal,
  receipt: ReceiptPosterInput
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const off: WxCanvas = api.createCanvas();
      off.width = RECEIPT_WIDTH;
      off.height = RECEIPT_HEIGHT;
      const ctx = off.getContext('2d');
      if (!ctx || typeof off.toTempFilePath !== 'function') {
        resolve(false);
        return;
      }
      drawCatExpressReceipt(ctx, receipt);
      off.toTempFilePath({
        fileType: 'png',
        destWidth: RECEIPT_WIDTH,
        destHeight: RECEIPT_HEIGHT,
        success: ({ tempFilePath }) => {
          if (typeof api.saveImageToPhotosAlbum !== 'function') {
            resolve(false);
            return;
          }
          api.saveImageToPhotosAlbum({
            filePath: tempFilePath,
            success: () => {
              api.showToast?.({ title: '面单已存相册', icon: 'success' });
              resolve(true);
            },
            fail: () => {
              api.showToast?.({ title: '未获相册权限，可继续下一关', icon: 'none' });
              resolve(false);
            },
          });
        },
        fail: () => resolve(false),
      });
    } catch {
      resolve(false);
    }
  });
}

export type WxCatPolaroidShareOutcome = 'shared' | 'saved' | 'cancelled' | 'failed';
export type WxReceiptShareOutcome = WxCatPolaroidShareOutcome;

/**
 * 微信小游戏《猫快递面单》三合一晒单/存图：
 * 优先拉起微信官方 wx.showShareImageMenu（一键转发好友附带 ?challenge= 战书入口 / 发朋友圈 / 存相册），
 * 若旧版基础库不支持或原生调用异常则优雅回退至 wx.saveImageToPhotosAlbum，用户主动取消不报失败。
 */
export function shareOrSaveWxReceipt(
  api: WxGameGlobal,
  receipt: ReceiptPosterInput,
  entranceQuery?: string
): Promise<WxReceiptShareOutcome> {
  return new Promise((resolve) => {
    try {
      const off: WxCanvas = api.createCanvas();
      off.width = RECEIPT_WIDTH;
      off.height = RECEIPT_HEIGHT;
      const ctx = off.getContext('2d');
      if (!ctx || typeof off.toTempFilePath !== 'function') {
        resolve('failed');
        return;
      }
      drawCatExpressReceipt(ctx, receipt);
      off.toTempFilePath({
        fileType: 'png',
        destWidth: RECEIPT_WIDTH,
        destHeight: RECEIPT_HEIGHT,
        success: ({ tempFilePath }) => {
          const fallbackSave = () => {
            if (typeof api.saveImageToPhotosAlbum !== 'function') {
              resolve('failed');
              return;
            }
            try {
              api.saveImageToPhotosAlbum({
                filePath: tempFilePath,
                success: () => {
                  api.showToast?.({ title: '面单已存相册', icon: 'success' });
                  resolve('saved');
                },
                fail: () => {
                  api.showToast?.({ title: '未获相册权限，可在右上角转发战绩', icon: 'none' });
                  resolve('failed');
                },
              });
            } catch {
              resolve('failed');
            }
          };

          if (typeof api.showShareImageMenu === 'function') {
            try {
              api.showShareImageMenu({
                path: tempFilePath,
                needShowEntrance: true,
                ...(entranceQuery ? { entrancePath: `?${entranceQuery}` } : {}),
                success: () => resolve('shared'),
                fail: (err) => {
                  const msg =
                    typeof (err as { errMsg?: unknown })?.errMsg === 'string'
                      ? String((err as { errMsg: string }).errMsg)
                      : '';
                  if (/cancel/i.test(msg)) {
                    resolve('cancelled');
                    return;
                  }
                  fallbackSave();
                },
              });
              return;
            } catch {
              fallbackSave();
              return;
            }
          }

          fallbackSave();
        },
        fail: () => resolve('failed'),
      });
    } catch {
      resolve('failed');
    }
  });
}

/**
 * 微信小游戏《云吸猫拍立得》分享/保存：
 * 优先拉起微信官方 wx.showShareImageMenu（支持一键转发微信好友附带 ?cat= 直达入口、发朋友圈或存相册）；
 * 若旧版基础库不支持或原生调用异常则优雅回退至 wx.saveImageToPhotosAlbum，取消不报失败。
 */
export function shareOrSaveWxCatPolaroid(
  api: WxGameGlobal,
  cardInput: CatPolaroidCardInput,
  entranceQuery?: string
): Promise<WxCatPolaroidShareOutcome> {
  return new Promise((resolve) => {
    try {
      const off: WxCanvas = api.createCanvas();
      off.width = CAT_CARD_WIDTH;
      off.height = CAT_CARD_HEIGHT;
      const ctx = off.getContext('2d');
      if (!ctx || typeof off.toTempFilePath !== 'function') {
        resolve('failed');
        return;
      }
      drawCatPolaroidCard(ctx, cardInput);
      off.toTempFilePath({
        fileType: 'png',
        destWidth: CAT_CARD_WIDTH,
        destHeight: CAT_CARD_HEIGHT,
        success: ({ tempFilePath }) => {
          const fallbackSave = () => {
            if (typeof api.saveImageToPhotosAlbum !== 'function') {
              resolve('failed');
              return;
            }
            try {
              api.saveImageToPhotosAlbum({
                filePath: tempFilePath,
                success: () => {
                  api.showToast?.({ title: '拍立得已存相册', icon: 'success' });
                  resolve('saved');
                },
                fail: () => {
                  api.showToast?.({ title: '未获相册权限，可在右上角转发分享', icon: 'none' });
                  resolve('failed');
                },
              });
            } catch {
              resolve('failed');
            }
          };

          if (typeof api.showShareImageMenu === 'function') {
            try {
              api.showShareImageMenu({
                path: tempFilePath,
                needShowEntrance: true,
                ...(entranceQuery ? { entrancePath: `?${entranceQuery}` } : {}),
                success: () => resolve('shared'),
                fail: (err) => {
                  const msg =
                    typeof (err as { errMsg?: unknown })?.errMsg === 'string'
                      ? String((err as { errMsg: string }).errMsg)
                      : '';
                  if (/cancel/i.test(msg)) {
                    resolve('cancelled');
                    return;
                  }
                  fallbackSave();
                },
              });
              return;
            } catch {
              fallbackSave();
              return;
            }
          }

          fallbackSave();
        },
        fail: () => resolve('failed'),
      });
    } catch {
      resolve('failed');
    }
  });
}

/**
 * 微信小游戏最小合成音频原型（基础库 2.19.0+）：
 * 验证猫叫振荡器+滤波、入箱水滴与封箱短音三条链，能力不足或异常时自动静默降级。
 */
export class WxMinimalSoundBridge {
  private readonly api: WxGameGlobal;
  private ctx: WxWebAudioContext | null = null;
  private muted = false;
  private hidden = false;
  private disposed = false;
  private lastToneMs = 0;

  constructor(api: WxGameGlobal) {
    this.api = api;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.suspendContext();
    }
  }

  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.suspendContext();
    }
  }

  private suspendContext(): void {
    if (!this.ctx || typeof this.ctx.suspend !== 'function') return;
    try {
      void this.ctx.suspend().catch(() => {});
    } catch {
      // ignore suspend errors
    }
  }

  destroy(): void {
    this.disposed = true;
    const prev = this.ctx;
    this.ctx = null;
    if (!prev) return;
    try {
      if (typeof prev.close === 'function') {
        void prev.close().catch(() => {});
      } else {
        void prev.suspend?.().catch(() => {});
      }
    } catch {
      // ignore close errors
    }
  }

  unlock(): void {
    if (
      this.muted ||
      this.hidden ||
      this.disposed ||
      typeof this.api.createWebAudioContext !== 'function'
    ) {
      return;
    }
    try {
      if (!this.ctx) {
        this.ctx = this.api.createWebAudioContext();
      }
      if (this.ctx && this.ctx.state !== 'running') {
        void this.ctx.resume?.().catch(() => {});
      }
    } catch {
      this.ctx = null;
    }
  }

  playTone(startFreq: number, endFreq: number, durationSec: number, gainPeak = 0.14): void {
    if (
      this.muted ||
      this.hidden ||
      this.disposed ||
      !this.ctx ||
      !this.ctx.createOscillator ||
      !this.ctx.createGain
    ) {
      return;
    }
    const nowMs = Date.now();
    if (nowMs - this.lastToneMs < 80) return;
    this.lastToneMs = nowMs;
    this.scheduleTone(startFreq, endFreq, durationSec, gainPeak);
  }

  playDeadEndSigh(): void {
    this.scheduleTone(244, 84, 0.32, 0.12);
  }

  playVictoryFanfare(): void {
    for (const [index, frequency] of [523.25, 659.25, 783.99, 1046.5].entries()) {
      this.scheduleTone(frequency, frequency, index === 3 ? 0.28 : 0.16, 0.11, index * 0.095);
    }
  }

  private scheduleTone(
    startFreq: number,
    endFreq: number,
    durationSec: number,
    gainPeak: number,
    delaySec = 0
  ): void {
    if (
      this.muted || this.hidden || this.disposed ||
      !this.ctx?.createOscillator || !this.ctx.createGain
    ) return;
    try {
      const now = this.ctx.currentTime + delaySec;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + durationSec);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // 能力不足时静默降级，确保核心可玩
    }
  }

  /** 五声音阶连消入箱水滴音（与 H5 端保持一致的升调爽感） */
  playBoxPlopBatch(plops: readonly EnteredPlopItem[]): void {
    if (
      this.muted ||
      this.hidden ||
      this.disposed ||
      !plops.length ||
      !this.ctx ||
      !this.ctx.createOscillator ||
      !this.ctx.createGain
    ) {
      return;
    }
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];
    try {
      const baseNow = this.ctx.currentTime;
      for (let i = 0; i < Math.min(plops.length, 6); i++) {
        const item = plops[i]!;
        const idx = Math.min(scale.length - 1, Math.max(0, item.comboCount - 1 + item.filled - 1));
        const freq = scale[idx]!;
        const t = baseNow + i * 0.068;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * 0.72, t);
        osc.frequency.exponentialRampToValueAtTime(freq, t + 0.055);
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.16);
      }
    } catch {
      // graceful silent degradation
    }
  }
}


/**
 * 微信小游戏离线媒体音频桥（原生 createInnerAudioContext）：
 * - 循环播放治愈猫咖 BGM（进撸猫室自动压低）+ 撸猫 ASMR 套件（顺毛、无缝呼噜、颤音、补蹭、3 音色撒娇喵）；
 * - 严格维护播放态机（已在播绝不重复 play，切后台/广告/中断/退页立刻全停且拒播，destroy 彻底释放）；
 * - 全音效自带按源冷却防连点叠播，避免 stop+seek+play 同步打架。
 */
export class WxMediaAudioBridge {
  private readonly api: WxGameGlobal;
  private bgmCtx: WxInnerAudioContext | null = null;
  private purrCtx: WxInnerAudioContext | null = null;
  private meowCtxs: WxInnerAudioContext[] = [];
  private readonly sfxPool = new Map<string, WxInnerAudioContext>();
  private readonly playingSfx = new Set<WxInnerAudioContext>();
  private readonly lastSfxPlayMs = new Map<string, number>();
  private activeVocalCtx: WxInnerAudioContext | null = null;
  private meowIdx = 0;
  private lastBrushMs = 0;
  private lastVocalMs = 0;
  private lastCatHopMs = 0;
  private masterMuted = false;
  private bgmMuted = false;
  private petRoomAmbience = false;
  private hidden = false;
  private interrupted = false;
  private adSuspended = false;
  private disposed = false;
  private unlocked = false;
  private bgmPlaying = false;
  private purrPlaying = false;
  private readonly onInterruptionBeginCb: () => void;
  private readonly onInterruptionEndCb: () => void;

  constructor(api: WxGameGlobal) {
    this.api = api;
    this.onInterruptionBeginCb = () => {
      this.interrupted = true;
      this.pauseBgm();
      this.stopAllTransient();
    };
    this.onInterruptionEndCb = () => {
      this.interrupted = false;
      this.syncBgm();
    };
    try {
      api.onAudioInterruptionBegin?.(this.onInterruptionBeginCb);
      api.onAudioInterruptionEnd?.(this.onInterruptionEndCb);
    } catch {
      // ignore unsupported interruption hook
    }
  }

  private canPlayAudio(): boolean {
    return (
      !this.disposed &&
      !this.masterMuted &&
      !this.hidden &&
      !this.interrupted &&
      !this.adSuspended
    );
  }

  private bindTransientLifecycle(ctx: WxInnerAudioContext): void {
    const clear = () => {
      this.playingSfx.delete(ctx);
      if (this.activeVocalCtx === ctx) {
        this.activeVocalCtx = null;
      }
    };
    ctx.onPlay?.(() => {
      this.playingSfx.add(ctx);
    });
    ctx.onEnded?.(clear);
    ctx.onStop?.(clear);
    ctx.onPause?.(clear);
    ctx.onError?.(clear);
  }

  private stopOneContext(ctx: WxInnerAudioContext | null): void {
    if (!ctx) return;
    this.playingSfx.delete(ctx);
    if (this.activeVocalCtx === ctx) {
      this.activeVocalCtx = null;
    }
    try {
      ctx.stop();
    } catch {
      // ignore
    }
  }

  private stopActiveVocal(): void {
    if (!this.activeVocalCtx) return;
    this.stopOneContext(this.activeVocalCtx);
  }

  /** 立刻停止所有一次性音效、猫叫与呼噜（切后台、弹广告、退页、切场景调用） */
  stopAllTransient(): void {
    this.stopActiveVocal();
    this.stopPurrImmediate();
    this.sfxPool.forEach((c) => {
      if (this.playingSfx.has(c) || c.paused === false) {
        this.stopOneContext(c);
      }
    });
    for (const c of this.meowCtxs) {
      if (this.playingSfx.has(c) || c.paused === false) {
        this.stopOneContext(c);
      }
    }
    this.playingSfx.clear();
  }

  private stopPurrImmediate(): void {
    if (!this.purrCtx) {
      this.purrPlaying = false;
      return;
    }
    const wasPlaying = this.purrPlaying || this.purrCtx.paused === false;
    this.purrPlaying = false;
    try {
      this.purrCtx.volume = 0;
      if (wasPlaying) {
        this.purrCtx.pause();
      }
    } catch {
      // ignore
    }
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return;
    this.hidden = hidden;
    if (hidden) {
      this.pauseBgm();
      this.stopAllTransient();
    } else {
      this.syncBgm();
    }
  }

  setAdSuspended(suspended: boolean): void {
    if (this.adSuspended === suspended) return;
    this.adSuspended = suspended;
    if (suspended) {
      this.pauseBgm();
      this.stopAllTransient();
    } else {
      this.syncBgm();
    }
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.api.offAudioInterruptionBegin?.(this.onInterruptionBeginCb);
      this.api.offAudioInterruptionEnd?.(this.onInterruptionEndCb);
    } catch {
      // ignore
    }
    const destroyCtx = (c: WxInnerAudioContext | null) => {
      if (!c) return;
      try {
        c.stop();
      } catch {
        // ignore
      }
      try {
        c.destroy();
      } catch {
        // ignore
      }
    };
    destroyCtx(this.bgmCtx);
    destroyCtx(this.purrCtx);
    for (const c of this.meowCtxs) destroyCtx(c);
    this.sfxPool.forEach((c) => destroyCtx(c));

    this.bgmCtx = null;
    this.purrCtx = null;
    this.meowCtxs = [];
    this.sfxPool.clear();
    this.playingSfx.clear();
    this.lastSfxPlayMs.clear();
    this.activeVocalCtx = null;
    this.bgmPlaying = false;
    this.purrPlaying = false;
  }

  private ensureCreated(): void {
    if (
      this.disposed ||
      this.bgmCtx ||
      typeof this.api.createInnerAudioContext !== 'function'
    ) {
      return;
    }
    try {
      const bgm = this.api.createInnerAudioContext();
      bgm.src = 'media/bgm_cat_cafe.mp3';
      bgm.loop = true;
      bgm.volume = this.petRoomAmbience ? 0.09 : 0.22;
      bgm.onPlay?.(() => {
        this.bgmPlaying = true;
      });
      bgm.onPause?.(() => {
        this.bgmPlaying = false;
      });
      bgm.onStop?.(() => {
        this.bgmPlaying = false;
      });
      bgm.onEnded?.(() => {
        this.bgmPlaying = false;
      });
      bgm.onError?.(() => {
        this.bgmPlaying = false;
      });
      this.bgmCtx = bgm;

      const purr = this.api.createInnerAudioContext();
      purr.src = 'media/sfx_pet_purr_loop.mp3';
      purr.loop = true;
      purr.volume = 0;
      purr.onPlay?.(() => {
        this.purrPlaying = true;
      });
      purr.onPause?.(() => {
        this.purrPlaying = false;
      });
      purr.onStop?.(() => {
        this.purrPlaying = false;
      });
      purr.onEnded?.(() => {
        this.purrPlaying = false;
      });
      purr.onError?.(() => {
        this.purrPlaying = false;
      });
      this.purrCtx = purr;

      const files = [
        'media/sfx_pet_meow_bliss.mp3',
        'media/meow_happy_1.mp3',
        'media/meow_happy_2.mp3',
      ];
      this.meowCtxs = files.map((src) => {
        const c = this.api.createInnerAudioContext!();
        c.src = src;
        c.loop = false;
        c.volume = 0.68;
        this.bindTransientLifecycle(c);
        return c;
      });
    } catch {
      this.bgmCtx = null;
      this.purrCtx = null;
      this.meowCtxs = [];
    }
  }

  private playOneShot(
    src: string,
    volume = 0.62,
    rate = 1.0,
    monophonicVocal = false,
    cooldownMs = 120
  ): boolean {
    if (
      !this.canPlayAudio() ||
      typeof this.api.createInnerAudioContext !== 'function'
    ) {
      return false;
    }
    const now = Date.now();
    const prevMs = this.lastSfxPlayMs.get(src) ?? 0;
    if (cooldownMs > 0 && now - prevMs < cooldownMs) {
      // 冷却期内直接吸收，不回退到振荡器蜂鸣，杜绝连点叠播
      return true;
    }
    this.lastSfxPlayMs.set(src, now);

    try {
      if (monophonicVocal) {
        this.stopActiveVocal();
      }
      let ctx = this.sfxPool.get(src);
      if (!ctx) {
        ctx = this.api.createInnerAudioContext();
        ctx.src = src;
        ctx.loop = false;
        this.bindTransientLifecycle(ctx);
        this.sfxPool.set(src, ctx);
      }
      // 仅对仍在播放的实例先 stop()（微信 stop() 会自带归零，不再同步连写 seek(0) 造成指令打架）
      if (this.playingSfx.has(ctx) || ctx.paused === false) {
        ctx.stop();
      }
      ctx.volume = Math.max(0, Math.min(1, volume));
      if (typeof ctx.playbackRate === 'number') {
        ctx.playbackRate = Math.max(0.7, Math.min(1.4, rate));
      }
      this.playingSfx.add(ctx);
      ctx.play();
      if (monophonicVocal) {
        this.activeVocalCtx = ctx;
      }
      return true;
    } catch {
      return false;
    }
  }

  unlock(): void {
    if (this.disposed) return;
    this.unlocked = true;
    this.ensureCreated();
    this.syncBgm();
  }

  setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    if (muted) {
      this.stopAllTransient();
    }
    this.syncBgm();
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.syncBgm();
  }

  setPetRoomAmbience(active: boolean): void {
    this.petRoomAmbience = active;
    if (!active) {
      this.stopAllTransient();
    }
    if (this.bgmCtx) {
      this.bgmCtx.volume = active ? 0.09 : 0.22;
    }
  }

  private pauseBgm(): void {
    if (!this.bgmCtx) {
      this.bgmPlaying = false;
      return;
    }
    const wasPlaying = this.bgmPlaying || this.bgmCtx.paused === false;
    this.bgmPlaying = false;
    if (!wasPlaying) return;
    try {
      this.bgmCtx.pause();
    } catch {
      // ignore pause errors
    }
  }

  private syncBgm(): void {
    if (!this.bgmCtx) return;
    const shouldPlay = this.unlocked && !this.bgmMuted && this.canPlayAudio();
    try {
      this.bgmCtx.volume = this.petRoomAmbience ? 0.09 : 0.22;
      if (shouldPlay) {
        if (!this.bgmPlaying) {
          this.bgmPlaying = true;
          this.bgmCtx.play();
        }
      } else {
        this.pauseBgm();
      }
    } catch {
      this.bgmPlaying = false;
    }
  }

  playPetFurBrush(speed01: number): boolean {
    if (!this.canPlayAudio()) return false;
    const now = Date.now();
    if (now - this.lastBrushMs < 130) return true;
    this.lastBrushMs = now;
    const s = Math.max(0.1, Math.min(1, speed01));
    return this.playOneShot(
      'media/sfx_pet_fur_brush.mp3',
      0.34 + s * 0.22,
      0.92 + s * 0.2,
      false,
      120
    );
  }

  setPetPurrIntensity(intensity01: number): void {
    if (!this.purrCtx) return;
    const target =
      !this.canPlayAudio() || !this.petRoomAmbience
        ? 0
        : Math.max(0, Math.min(1, intensity01));
    try {
      if (target > 0.04) {
        this.purrCtx.volume = target * 0.34;
        if (!this.purrPlaying) {
          this.purrPlaying = true;
          this.purrCtx.play();
        }
      } else {
        this.stopPurrImmediate();
      }
    } catch {
      this.purrPlaying = false;
    }
  }

  playPetTrill(): boolean {
    if (!this.canPlayAudio()) return false;
    const now = Date.now();
    if (now - this.lastVocalMs < 380) return true;
    this.lastVocalMs = now;
    return this.playOneShot('media/sfx_pet_trill.mp3', 0.54, 1.0, true, 320);
  }

  playPetNuzzle(): boolean {
    if (!this.canPlayAudio()) return false;
    const now = Date.now();
    if (now - this.lastVocalMs < 260) return true;
    this.lastVocalMs = now;
    return this.playOneShot('media/sfx_pet_nuzzle.mp3', 0.46, 1.0, true, 240);
  }

  playHappyMeow(): void {
    if (!this.canPlayAudio()) return;
    const now = Date.now();
    if (now - this.lastVocalMs < 420) return;
    this.lastVocalMs = now;
    this.ensureCreated();
    if (this.meowCtxs.length === 0) return;
    this.stopActiveVocal();
    const c = this.meowCtxs[this.meowIdx % this.meowCtxs.length]!;
    this.meowIdx += 1;
    try {
      if (this.playingSfx.has(c) || c.paused === false) {
        c.stop();
      }
      this.playingSfx.add(c);
      c.play();
      this.activeVocalCtx = c;
    } catch {
      this.playingSfx.delete(c);
    }
  }

  playCatHop(): boolean {
    if (!this.canPlayAudio()) return false;
    const now = Date.now();
    if (now - this.lastCatHopMs < 520) return true;
    this.lastCatHopMs = now;
    this.lastVocalMs = now;
    return this.playOneShot('media/sfx_cat_hop.mp3', 0.46, 1.0, true, 480);
  }

  playBlockedBump(): boolean {
    if (!this.canPlayAudio()) return false;
    const now = Date.now();
    if (now - this.lastVocalMs < 260) return true;
    this.lastVocalMs = now;
    return this.playOneShot('media/sfx_cat_bump_grump.mp3', 0.5, 1.0, true, 240);
  }

  playBoxSeal(skin: ContainerSkinId = 'standard_carton'): boolean {
    switch (skin) {
      case 'air_fryer':
        return this.playOneShot('media/sfx_seal_airfryer.mp3', 0.62, 1.0, false, 160);
      case 'open_laptop':
        return this.playOneShot('media/sfx_seal_keyboard.mp3', 0.64, 1.0, false, 160);
      case 'supermarket_bag':
      case 'lucky_pouch':
        return this.playOneShot('media/sfx_seal_bag.mp3', 0.6, 1.0, false, 160);
      case 'torn_shoebox':
      case 'felt_nest':
        return this.playOneShot('media/sfx_seal_tape.mp3', 0.6, 0.91, false, 160);
      case 'standard_carton':
      default:
        return this.playOneShot('media/sfx_seal_tape.mp3', 0.62, 1.0, false, 160);
    }
  }

  playReceiptPrint(): boolean {
    return this.playOneShot('media/sfx_receipt_printer.mp3', 0.6, 1.0, false, 300);
  }

  playVictoryChime(): boolean {
    return this.playOneShot('media/sfx_victory_chime.mp3', 0.64, 1.0, false, 450);
  }
}
