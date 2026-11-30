/**
 * 跨端画布宿主适配器（隔离 DOM / 微信小游戏主画布创建权、逻辑尺寸、帧调度与显隐事件）
 * 铁律：主画布由宿主壳创建并传入（微信小游戏首次 wx.createCanvas() 返回上屏画布，后续返回离屏画布）。
 */
export interface CanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D | null;
}

export interface BoardCanvasHost {
  /** 返回逻辑 CSS 像素宽高 */
  getLogicalSize(): { width: number; height: number };
  /** 返回当前设备像素比（内部仍会钳制上限 2） */
  getDevicePixelRatio(): number;
  /** 返回逻辑坐标下的点击换算（若已传画布局部逻辑坐标可直通） */
  clientToCanvasLogical(clientX: number, clientY: number): { x: number; y: number };
  /** 创建离屏缓存画布；若返回 null 或抛出异常，BoardRenderer 将自动退回主屏直绘 */
  createOffscreenCanvas(width: number, height: number): CanvasLike | null;
  /** 单调时钟（毫秒） */
  now(): number;
  requestAnimationFrame(cb: (time: number) => void): number;
  cancelAnimationFrame(id: number): void;
  isHidden(): boolean;
  onVisibilityChange(cb: () => void): () => void;
}
