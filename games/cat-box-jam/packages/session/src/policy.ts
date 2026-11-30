export type PlatformId = 'web' | 'xhs' | 'wechat-game';

/**
 * 救场与预解锁门控模式（严禁使用分享/发笔记成功回调作为发奖凭证）
 * - simulated_ad: Web 试玩/E2E 3 秒模拟激励视频
 * - daily_quota: 小红书小工具首发本地每日免费救场额度（不与单关 2 次上限冲突）
 * - rewarded_video: 微信小游戏真实激励视频广告（仅在 onClose isEnded === true 发放）
 */
export type ReviveGateMode = 'simulated_ad' | 'daily_quota' | 'rewarded_video';

export interface PlatformPolicy {
  readonly platform: PlatformId;
  readonly reviveGateMode: ReviveGateMode;
  readonly dailyFreeReviveQuota: number;
  readonly exposeDiagnosticBridge: boolean;
  readonly showTelemetryDiagnostics: boolean;
  readonly receiptFooterBrandText: string;
}

export const WEB_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'web',
  reviveGateMode: 'simulated_ad',
  dailyFreeReviveQuota: 0,
  exposeDiagnosticBridge: true,
  showTelemetryDiagnostics: false,
  receiptFooterBrandText: '猫猫钻纸箱',
};

export const XHS_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'xhs',
  reviveGateMode: 'daily_quota',
  dailyFreeReviveQuota: 3,
  exposeDiagnosticBridge: false,
  showTelemetryDiagnostics: false,
  receiptFooterBrandText: '小红书搜「猫猫钻纸箱」',
};

export const WECHAT_GAME_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'wechat-game',
  reviveGateMode: 'rewarded_video',
  dailyFreeReviveQuota: 0,
  exposeDiagnosticBridge: false,
  showTelemetryDiagnostics: false,
  receiptFooterBrandText: '微信小游戏 · 猫猫钻纸箱',
};
