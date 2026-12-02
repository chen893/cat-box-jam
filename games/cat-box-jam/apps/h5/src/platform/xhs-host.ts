import {
  GAME_COPY,
  MemoryStorageAdapter,
  XHS_PLATFORM_POLICY,
  type StorageAdapter,
} from '@cat-box-jam/session';
import type { H5PlatformHost, SaveReceiptResult } from './host.ts';

interface XhsMiniToolBridge {
  getStorage?: (opts: {
    key: string;
    success?: (res: { data?: unknown }) => void;
    fail?: (err: unknown) => void;
  }) => void;
  setStorage?: (opts: {
    key: string;
    data: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  getWindowInfo?: () => {
    statusBarHeight?: number;
    safeArea?: { top?: number; bottom?: number };
    capsule?: { bottom?: number; top?: number; height?: number };
  };
  saveImageToPhotosAlbum?: (opts: {
    filePath?: string;
    base64?: string;
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
  postNote?: (opts: {
    title?: string;
    images?: string[];
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
}

declare global {
  interface Window {
    xhs?: {
      miniTool?: XhsMiniToolBridge;
    };
  }
}

function getXhsBridge(): XhsMiniToolBridge | null {
  if (typeof window === 'undefined') return null;
  return window.xhs?.miniTool ?? null;
}

function isStorageNotFoundError(err: unknown): boolean {
  if (!err) return false;
  const msg =
    typeof err === 'string'
      ? err
      : typeof (err as { errMsg?: unknown }).errMsg === 'string'
        ? String((err as { errMsg: string }).errMsg)
        : typeof (err as { message?: unknown }).message === 'string'
          ? String((err as { message: string }).message)
          : '';
  return /not\s*found|no\s*such\s*key|key\s*not\s*exist|data\s*not\s*found|不存在|未找到/i.test(
    msg
  );
}

/**
 * 小红书容器异步存储适配器（9.46+）：
 * 严格遵循小红书规范：业务存储走容器 Storage，版本未知/缺方法/拒绝/失败时绝不静默回退浏览器 localStorage；
 * 且读档发生非“键不存在”的容器 fail 时抛出异常，交由 session 开启写保护防止覆盖已有存档。
 */
class XhsContainerStorageAdapter implements StorageAdapter {
  private readonly volatileFallback = new MemoryStorageAdapter();

  async getItem(key: string): Promise<string | null> {
    const bridge = getXhsBridge();
    if (!bridge || typeof bridge.getStorage !== 'function') {
      return this.volatileFallback.getItem(key);
    }
    return new Promise<string | null>((resolve, reject) => {
      try {
        bridge.getStorage!({
          key,
          success: (res) => {
            if (typeof res?.data === 'string') {
              resolve(res.data);
            } else if (res?.data !== undefined && res?.data !== null) {
              try {
                resolve(JSON.stringify(res.data));
              } catch {
                reject(new Error('xhs_storage_serialize_failed'));
              }
            } else {
              resolve(null);
            }
          },
          fail: (err) => {
            if (isStorageNotFoundError(err)) {
              resolve(null);
            } else {
              reject(err instanceof Error ? err : new Error('xhs_storage_read_failed'));
            }
          },
        });
      } catch (err) {
        reject(err instanceof Error ? err : new Error('xhs_storage_read_exception'));
      }
    });
  }

  async setItem(key: string, value: string): Promise<void> {
    const bridge = getXhsBridge();
    if (!bridge || typeof bridge.setStorage !== 'function') {
      await this.volatileFallback.setItem(key, value);
      return;
    }
    await new Promise<void>((resolve) => {
      try {
        bridge.setStorage!({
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

export function createXhsPlatformHost(): H5PlatformHost {
  return {
    policy: XHS_PLATFORM_POLICY,
    storage: new XhsContainerStorageAdapter(),
    async applySafeAreaInsets(): Promise<void> {
      const bridge = getXhsBridge();
      if (!bridge || typeof bridge.getWindowInfo !== 'function') {
        return;
      }
      try {
        const info = bridge.getWindowInfo();
        const capsuleBottom = info?.capsule?.bottom ?? 0;
        const safeTop = info?.safeArea?.top ?? info?.statusBarHeight ?? 0;
        const topInsetPx = Math.max(6, Math.round(Math.max(capsuleBottom, safeTop)));
        if (topInsetPx > 6) {
          document.documentElement.style.setProperty(
            '--platform-top-inset',
            `${topInsetPx}px`
          );
        }
      } catch {
        // 版本低于 9.49/9.55 时静默沿用 CSS env(safe-area-inset-top)
      }
    },
    async saveReceiptImage(dataUrl: string, filename: string): Promise<SaveReceiptResult> {
      const bridge = getXhsBridge();
      const isPolaroid = filename.includes('polaroid');
      const okMsg = isPolaroid ? GAME_COPY.savePolaroidOk : GAME_COPY.saveReceiptOk;
      if (!bridge || typeof bridge.saveImageToPhotosAlbum !== 'function') {
        return {
          ok: false,
          message: GAME_COPY.saveNoPermission,
        };
      }
      return new Promise<SaveReceiptResult>((resolve) => {
        try {
          bridge.saveImageToPhotosAlbum!({
            filePath: dataUrl,
            base64: dataUrl,
            success: () => resolve({ ok: true, message: okMsg }),
            fail: () =>
              resolve({
                ok: false,
                message: GAME_COPY.saveNoPermission,
              }),
          });
        } catch {
          resolve({
            ok: false,
            message: GAME_COPY.saveNoPermission,
          });
        }
      });
    },
    async shareNoteVoluntarily(dataUrl: string, title: string): Promise<boolean> {
      const bridge = getXhsBridge();
      if (!bridge || typeof bridge.postNote !== 'function') {
        return false;
      }
      return new Promise<boolean>((resolve) => {
        try {
          bridge.postNote!({
            title,
            images: [dataUrl],
            success: () => resolve(true),
            fail: () => resolve(false),
          });
        } catch {
          resolve(false);
        }
      });
    },
  };
}
