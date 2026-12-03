import {
  GAME_COPY,
  WEB_PLATFORM_POLICY,
  type StorageAdapter,
} from '@cat-box-jam/session';
import type { H5PlatformHost, SaveReceiptResult } from './host.ts';

class WebLocalStorageAdapter implements StorageAdapter {
  async getItem(key: string): Promise<string | null> {
    return window.localStorage.getItem(key);
  }

  async setItem(key: string, value: string): Promise<void> {
    window.localStorage.setItem(key, value);
  }

  async withExclusiveWrite<T>(key: string, write: () => Promise<T>): Promise<T> {
    if (navigator.locks) {
      return navigator.locks.request(key, write);
    }

    // A read-write transaction serializes tabs on browsers without Web Locks.
    // The enclosed storage operations use synchronous localStorage.
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('cat-box-jam-lock', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('writes');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('game_storage_lock_blocked'));
    });
    try {
      return await new Promise<T>((resolve, reject) => {
        const transaction = db.transaction('writes', 'readwrite');
        const request = transaction.objectStore('writes').get(key);
        request.onsuccess = () => void write().then(resolve, reject);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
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
