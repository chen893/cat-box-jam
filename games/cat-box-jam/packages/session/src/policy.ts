export type PlatformId = 'web' | 'xhs' | 'wechat-game';

/**
 * 救场与道具门控模式（严禁使用非确定性社交回调作为发奖凭证）
 * - daily_quota: Web 与小红书首发本地每日免费额度（正式包绝不展示假激励视频占位窗）
 * - rewarded_video: 微信小游戏真实激励视频广告（仅在 onClose isEnded === true 发放）
 */
export type ReviveGateMode = 'daily_quota' | 'rewarded_video';

export interface PlatformPolicy {
  readonly platform: PlatformId;
  readonly reviveGateMode: ReviveGateMode;
  readonly dailyFreeReviveQuota: number;
  readonly exposeDiagnosticBridge: boolean;
  readonly receiptFooterBrandText: string;
}

export const WEB_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'web',
  reviveGateMode: 'daily_quota',
  dailyFreeReviveQuota: 3,
  exposeDiagnosticBridge: false,
  receiptFooterBrandText: '猫猫钻纸箱',
};

export const XHS_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'xhs',
  reviveGateMode: 'daily_quota',
  dailyFreeReviveQuota: 3,
  exposeDiagnosticBridge: false,
  receiptFooterBrandText: '小红书搜「猫猫钻纸箱」',
};

export const WECHAT_GAME_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'wechat-game',
  reviveGateMode: 'rewarded_video',
  dailyFreeReviveQuota: 0,
  exposeDiagnosticBridge: false,
  receiptFooterBrandText: '微信小游戏 · 猫猫钻纸箱',
};
