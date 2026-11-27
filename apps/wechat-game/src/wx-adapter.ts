import { drawCatExpressReceipt, RECEIPT_HEIGHT, RECEIPT_WIDTH } from '@cat-box-jam/render';
import type { BoardCanvasHost, CanvasLike, ReceiptPosterInput } from '@cat-box-jam/render';
import type { StorageAdapter } from '@cat-box-jam/session';
import type { WxCanvas, WxGameGlobal, WxWebAudioContext } from './wx-types.ts';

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

  constructor(api: WxGameGlobal) {
    this.api = api;
  }

  getItem(key: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      try {
        this.api.getStorage({
          key,
          success: (res) => resolve(typeof res?.data === 'string' ? res.data : null),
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
    return new Promise((resolve) => {
      try {
        this.api.setStorage({
          key,
          data: value,
          success: () => resolve(),
          fail: () => resolve(),
        });
      } catch {
        resolve();
      }
    });
  }
}

export interface WxHostMetrics {
  windowWidth: number;
  windowHeight: number;
  pixelRatio: number;
  topSafePx: number;
}

export function readWxHostMetrics(api: WxGameGlobal): WxHostMetrics {
  const win =
    typeof api.getWindowInfo === 'function' ? api.getWindowInfo() : api.getSystemInfoSync();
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
  return {
    windowWidth: win.windowWidth || 375,
    windowHeight: win.windowHeight || 667,
    pixelRatio: Math.min(win.pixelRatio || 1, 2),
    topSafePx: Math.round(topSafePx),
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
  boardOffsetY: number
): BoardCanvasHost {
  let hidden = false;
  const listeners = new Set<() => void>();

  api.onHide?.(() => {
    hidden = true;
    for (const cb of listeners) cb();
  });
  api.onShow?.(() => {
    hidden = false;
    for (const cb of listeners) cb();
  });

  return {
    getLogicalSize: () => ({
      width: metrics.windowWidth,
      height: Math.max(320, metrics.windowHeight - boardOffsetY),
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

/**
 * 微信小游戏激励视频封装（仅在 onClose 且 res.isEnded === true 时返回 true）
 */
export function showWxRewardedVideo(
  api: WxGameGlobal,
  adUnitId: string
): Promise<{ ended: boolean; error?: string }> {
  if (!adUnitId || typeof api.createRewardedVideoAd !== 'function') {
    return Promise.resolve({ ended: false, error: 'ad_unit_not_configured' });
  }
  return new Promise((resolve) => {
    try {
      const ad = api.createRewardedVideoAd!({ adUnitId });
      let settled = false;
      const cleanup = (onClose: (res?: { isEnded?: boolean }) => void, onErr: () => void) => {
        ad.offClose?.(onClose);
        ad.offError?.(onErr);
      };
      const onClose = (res?: { isEnded?: boolean }) => {
        if (settled) return;
        settled = true;
        cleanup(onClose, onErr);
        resolve({ ended: Boolean(res?.isEnded) });
      };
      const onErr = () => {
        if (settled) return;
        settled = true;
        cleanup(onClose, onErr);
        resolve({ ended: false, error: 'ad_load_or_show_failed' });
      };
      ad.onClose(onClose);
      ad.onError(onErr);
      ad.show().catch(() => {
        ad.load()
          .then(() => ad.show())
          .catch(() => onErr());
      });
    } catch {
      resolve({ ended: false, error: 'ad_exception' });
    }
  });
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

/**
 * 微信小游戏最小合成音频原型（基础库 2.19.0+）：
 * 验证猫叫振荡器+滤波、入箱水滴与封箱短音三条链，能力不足或异常时自动静默降级。
 */
export class WxMinimalSoundBridge {
  private readonly api: WxGameGlobal;
  private ctx: WxWebAudioContext | null = null;
  private muted = false;

  constructor(api: WxGameGlobal) {
    this.api = api;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  unlock(): void {
    if (this.muted || typeof this.api.createWebAudioContext !== 'function') return;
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
    if (this.muted || !this.ctx || !this.ctx.createOscillator || !this.ctx.createGain) return;
    try {
      const now = this.ctx.currentTime;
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
}
