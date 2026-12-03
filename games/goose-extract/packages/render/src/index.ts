export type {
  RenderHost,
  RenderPlatformAdapter,
  ViewportMetrics,
  FrameStats,
  MemoryStats,
  TouchAimGuideState,
  AimGuideOptions,
  RenderQualityTier,
} from './renderer.ts';
export {
  GooseRenderer,
  ADAPTIVE_QUALITY_FPS_THRESHOLD,
  ADAPTIVE_QUALITY_HOLD_SEC,
} from './renderer.ts';
export { PCFShadowMap, PCFSoftShadowMap } from 'three';
export type { CompanionGoslingRig } from './models.ts';
export { buildCompanionGoslingMesh } from './models.ts';
export type {
  OffscreenCanvasLike,
  OffscreenCanvasFactory,
  UiIconKind,
  PixelTextureBank,
} from './pixel-textures.ts';
export {
  ALL_UI_ICON_KINDS,
  getItemIconDataUrl,
  getUiIconDataUrl,
  getItemIconCanvas,
  getUiIconCanvas,
  createPixelTextureBank,
  createGroundMapTexture,
  createStaticWorldAtlas,
  setDefaultCanvasFactory,
  PALETTE,
  PIXEL_MAG_FILTER,
  PIXEL_MIN_FILTER,
} from './pixel-textures.ts';
