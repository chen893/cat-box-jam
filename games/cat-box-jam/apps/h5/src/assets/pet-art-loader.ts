import type { LoungeCatId } from '@cat-box-jam/core';
import type { PetArtAssets } from '@cat-box-jam/render';
import { PET_ART_MEDIA_URLS } from './media-manifest.ts';

function loadImageSafe(src: string, onLoaded: (img: HTMLImageElement) => void): void {
  if (typeof Image === 'undefined' || !src) return;
  try {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        onLoaded(img);
      }
    };
    img.onerror = () => {
      // 静默降级至纯 Canvas 矢量绘制，保证离线或弱网零报错
    };
    img.src = src;
  } catch {
    // 忽略受限环境异常
  }
}

/**
 * 渐进式加载独立撸猫室所需的 8 张厚涂毛绒 WebP 素材：
 * - 单次触发后幂等缓存，每解码完成一张即回调通知渲染器无缝切入条带弹簧形变模式；
 * - 任一图片失败时静默回退至矢量大福猫，绝不阻塞主流程或抛出未捕获异常。
 */
export class PetArtLoader {
  private started = false;
  private readonly assets: PetArtAssets = {
    bg: null,
    hand: null,
    cats: {},
  };

  ensureLoading(onUpdate: (assets: PetArtAssets) => void): void {
    if (this.started) {
      onUpdate(this.assets);
      return;
    }
    this.started = true;

    loadImageSafe(PET_ART_MEDIA_URLS.bg, (img) => {
      this.assets.bg = img;
      onUpdate(this.assets);
    });

    loadImageSafe(PET_ART_MEDIA_URLS.hand, (img) => {
      this.assets.hand = img;
      onUpdate(this.assets);
    });

    const catEntries = Object.entries(PET_ART_MEDIA_URLS.cats) as Array<
      [LoungeCatId, string | undefined]
    >;
    for (const [catId, url] of catEntries) {
      if (!url) continue;
      loadImageSafe(url, (img) => {
        if (!this.assets.cats) this.assets.cats = {};
        this.assets.cats[catId] = img;
        onUpdate(this.assets);
      });
    }
  }
}
