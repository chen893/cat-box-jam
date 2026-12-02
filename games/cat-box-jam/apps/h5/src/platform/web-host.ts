import {
  GAME_COPY,
  WEB_PLATFORM_POLICY,
  type StorageAdapter,
} from '@cat-box-jam/session';
import type { H5PlatformHost, SaveReceiptResult } from './host.ts';

class WebLocalStorageAdapter implements StorageAdapter {
  getItemSync(key: string): string | null {
    return window.localStorage.getItem(key);
  }

  async getItem(key: string): Promise<string | null> {
    return window.localStorage.getItem(key);
  }

  async setItem(key: string, value: string): Promise<void> {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // ignore storage quota errors
    }
  }
}

export function createWebPlatformHost(): H5PlatformHost {
  return {
    policy: WEB_PLATFORM_POLICY,
    storage: new WebLocalStorageAdapter(),
    async applySafeAreaInsets(): Promise<void> {
      // Web 端直接由 CSS env(safe-area-inset-*) 处理
    },
    async saveReceiptImage(_dataUrl: string, _filename: string): Promise<SaveReceiptResult> {
      return { ok: true, message: GAME_COPY.saveDownloadStarted };
    },
  };
}
