import type { AudioPlatformAdapter } from '@goose-extract/audio';
import type { ItemKind } from '@goose-extract/core';
import {
  getItemIconDataUrl,
  getUiIconDataUrl,
  type OffscreenCanvasLike,
  type RenderHost,
  type RenderPlatformAdapter,
  type UiIconKind,
  type ViewportMetrics,
} from '@goose-extract/render';
import type { StorageAdapter } from '@goose-extract/session';

const webIconUrlCache = new Map<string, string>();

export function createWebOffscreenCanvas(
  width: number,
  height: number,
): OffscreenCanvasLike {
  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  return offscreen;
}

export function getWebItemIconDataUrl(id: ItemKind | UiIconKind): string {
  const key = `item:${id}`;
  const cached = webIconUrlCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const url = getItemIconDataUrl(id, createWebOffscreenCanvas);
  webIconUrlCache.set(key, url);
  return url;
}

export function getWebUiIconDataUrl(kind: UiIconKind): string {
  const key = `ui:${kind}`;
  const cached = webIconUrlCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const url = getUiIconDataUrl(kind, createWebOffscreenCanvas);
  webIconUrlCache.set(key, url);
  return url;
}

export function createWebRenderHost(canvasHost: HTMLElement): RenderHost {
  const glCanvas = document.createElement('canvas');
  canvasHost.appendChild(glCanvas);
  const rect = canvasHost.getBoundingClientRect();
  return {
    canvas: glCanvas,
    width: Math.max(1, Math.round(rect.width || window.innerWidth || 844)),
    height: Math.max(1, Math.round(rect.height || window.innerHeight || 390)),
    dpr: Math.min(window.devicePixelRatio || 1, 2),
    platform: createWebRenderPlatform(glCanvas),
  };
}

/**
 * Web StorageAdapter (LL-015):
 * - read(key) returns null ONLY when the key is genuinely absent.
 * - Storage I/O or permission exceptions are intentionally NOT swallowed so
 *   GooseSessionController enters read-only lock instead of wiping saves.
 */
export function createWebStorageAdapter(): StorageAdapter {
  return {
    read(key: string): string | null {
      return window.localStorage.getItem(key);
    },
    write(key: string, value: string): void {
      window.localStorage.setItem(key, value);
    },
  };
}

export function createWebRenderPlatform(
  canvas: HTMLCanvasElement,
): RenderPlatformAdapter {
  return {
    createOffscreenCanvas(width: number, height: number): OffscreenCanvasLike {
      return createWebOffscreenCanvas(width, height);
    },
    getViewportMetrics(): ViewportMetrics {
      const rect = canvas.getBoundingClientRect();
      return {
        width: rect.width || window.innerWidth || 1,
        height: rect.height || window.innerHeight || 1,
        dpr: Math.min(window.devicePixelRatio || 1, 2),
        offsetLeft: rect.left,
        offsetTop: rect.top,
      };
    },
    now(): number {
      return performance.now();
    },
  };
}

export interface WebMusicTrackHandle {
  play(): void;
  pause(): void;
  stop(): void;
  setLoop(loop: boolean): void;
  setVolume(volume: number): void;
  dispose(): void;
}

export type WebAudioPlatformAdapter = AudioPlatformAdapter & {
  createMusicTrack(url: string): WebMusicTrackHandle | null;
};

export function createWebAudioPlatform(): WebAudioPlatformAdapter {
  return {
    createAudioContext(sampleRate: number): AudioContext | null {
      const win = window as unknown as {
        AudioContext?: new (opts?: { sampleRate?: number }) => AudioContext;
        webkitAudioContext?: new (opts?: { sampleRate?: number }) => AudioContext;
      };
      const Ctor = win.AudioContext ?? win.webkitAudioContext;
      if (typeof Ctor !== 'function') {
        return null;
      }
      try {
        return new Ctor({ sampleRate });
      } catch {
        try {
          return new Ctor();
        } catch {
          return null;
        }
      }
    },
    onVisibilityChange(listener: (hidden: boolean) => void): () => void {
      const handler = (): void => {
        listener(document.visibilityState === 'hidden');
      };
      listener(document.visibilityState === 'hidden');
      document.addEventListener('visibilitychange', handler);
      return () => {
        document.removeEventListener('visibilitychange', handler);
      };
    },
    createMusicTrack(url: string): WebMusicTrackHandle | null {
      if (typeof Audio !== 'function') {
        return null;
      }
      try {
        const audio = new Audio(url);
        audio.preload = 'auto';
        return {
          play(): void {
            try {
              const p = audio.play();
              if (p && typeof p.catch === 'function') {
                void p.catch(() => {
                  // Ignore autoplay restriction before first user gesture.
                });
              }
            } catch {
              // Ignore restricted playback errors.
            }
          },
          pause(): void {
            try {
              audio.pause();
            } catch {
              // Ignore pause errors.
            }
          },
          stop(): void {
            try {
              audio.pause();
              audio.currentTime = 0;
            } catch {
              // Ignore stop errors.
            }
          },
          setLoop(loop: boolean): void {
            audio.loop = loop;
          },
          setVolume(volume: number): void {
            audio.volume = Math.max(0, Math.min(1, volume));
          },
          dispose(): void {
            try {
              audio.pause();
              audio.src = '';
              audio.load();
            } catch {
              // Ignore disposal errors.
            }
          },
        };
      } catch {
        return null;
      }
    },
  };
}
