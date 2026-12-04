import { GAME_COPY } from './copy.ts';

export type PlatformId = 'web' | 'xhs' | 'wechat-game';

/**
 * 救场与道具门控模式（严禁使用非确定性社交回调作为发奖凭证）
 * - fish_only: 本地小鱼干兑现（Web、小红书及未配置广告位的独立模式）
 * - rewarded_video: 微信小游戏真实激励视频广告（仅在 onClose isEnded === true 发放）
 */
export type ReviveGateMode = 'fish_only' | 'rewarded_video';

export interface PlatformPolicy {
  readonly platform: PlatformId;
  readonly reviveGateMode: ReviveGateMode;
  readonly receiptFooterBrandText: string;
}

export const WEB_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'web',
  reviveGateMode: 'fish_only',
  receiptFooterBrandText: '猫猫钻纸箱',
};

export const XHS_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'xhs',
  reviveGateMode: 'fish_only',
  receiptFooterBrandText: '小红书搜「猫猫钻纸箱」',
};

export const WECHAT_GAME_PLATFORM_POLICY: PlatformPolicy = {
  platform: 'wechat-game',
  reviveGateMode: 'rewarded_video',
  receiptFooterBrandText: `微信小游戏 · ${GAME_COPY.wechatGameTitle}`,
};
