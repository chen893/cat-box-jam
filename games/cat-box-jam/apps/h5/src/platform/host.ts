import type { PlatformPolicy, StorageAdapter } from '@cat-box-jam/session';

export interface SaveReceiptResult {
  ok: boolean;
  message: string;
}

export interface H5PlatformHost {
  readonly policy: PlatformPolicy;
  readonly storage: StorageAdapter;
  /** 应用顶部胶囊与安全区避让（小红书 9.49+/9.55+ 动态探测，Web 走 CSS safe-area） */
  applySafeAreaInsets(): Promise<void>;
  /** 导出/保存 3:4 面单图片（失败或拒权绝不阻断继续游戏） */
  saveReceiptImage(dataUrl: string, filename: string): Promise<SaveReceiptResult>;
  /** 可选：小红书自愿晒单笔记入口（绝不与任何游戏奖励挂钩） */
  shareNoteVoluntarily?(dataUrl: string, title: string): Promise<boolean>;
}
