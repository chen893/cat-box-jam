/**
 * 跨端共享玩家可见文案表（H5 Web / 小红书 / 微信小游戏统一读取，短句克制、零术语）
 */
export const GAME_COPY = {
  gameTitle: '猫猫钻纸箱',

  // 模式与导航
  dailyModeName: '今日残局',
  navLevels: '选关',
  navDaily: '残局',
  navContainers: '容器',
  navPetRoom: '撸猫',

  // 弹窗标题
  modalLevelsTitle: '选择关卡',
  modalContainersTitle: '选个箱子',
  modalCheckInTitle: '7 日签到',
  modalArchiveTitle: '猫箱档案',
  modalVictoryTitle: '封箱发车！',
  modalReceiptTitle: '猫快递面单',
  modalDeadEndTitle: '打包台堵住啦',

  // 局内操作与短提示（<= 10 字口语）
  propUndo: '撤回',
  propUndoBox: '退回换箱',
  propHint: '提示',
  toastUndoEmpty: '还没走过步哦',
  toastDocksFull: '先装满一个空出位置',
  toastNeedBox: (breedName: string) => `先点顶部${breedName}箱`,
  toastHintNone: '这步走死啦，点撤回换箱',
  toastHintBudget: '再试试点半满箱看挡路猫',
  toastDailyQuotaEmpty: '今天免费次数用完啦',
  toastFishInsufficient: '鱼干不足',
  toastFishSpentHint: '消耗 1 小鱼干开启提示',
  toastFishSpentUndo: '消耗 1 小鱼干撤回',
  toastFishSpentSwap: '消耗 1 小鱼干退回换箱',
  toastFishSpentRevive: '消耗 1 小鱼干加开台位',
  toastDailyLocked: '通第 5 关解锁今日残局',
  challengeBannerTitle: '好友同关挑战',
  toastActionUnavailable: '现在用不了这个道具',
  toastRestartConfirm: '再点一次重来本关',
  toastRestartStreakWarn: (streak: number) => `再点重来会断 ${streak} 连胜`,
  toastSwitchLevelStreakWarn: (streak: number) => `切关会断 ${streak} 连胜，再点确认`,

  // 堵车与救场弹窗
  deadEndRewindBox: '退回选箱前',
  deadEndRetry: '重玩本关',
  deadEndRetryStreak: (streak: number) => `断 ${streak} 连胜重玩`,
  deadEndShareHelp: '邀请好友试这关',
  deadEndNoReviveLimit: '退回换个箱子试试吧',
  deadEndNoQuota: '今天免费次数用完啦，可用小鱼干或重玩本关',
  deadEndUnsolvable: '可退回选箱前，换个顺序试试',
  deadEndReviveFailed: '这招行不通，试试退回换箱吧',
  deadEndStreakHint: (streak: number) => `救场或退回可保住 ${streak} 连胜`,

  // 胜利与分享
  victoryShareReceipt: '晒面单',
  victoryHighlightTag: '高光',
  victoryNextMain: '下一关',
  victoryReturnMain: '回主线',
  victoryReturnMine: '回我的关卡',
  victoryAllClearNext: '玩今日残局',
  wxShareReceiptBtn: '分享面单',
  wxSaveReceiptBtn: '保存相册',
  victoryCopyChallengeOk: '已复制，发给好友试试这关',
  victoryHelpCopiedOk: '已复制，发给好友帮忙过这关',
  victoryShareFallback: '点右上角转发给好友吧',

  // 签到与撸猫
  checkInAllDone: '7 天奖励全领完啦',
  checkInAlreadyToday: '今天领过啦，明天再来',
  checkInClockAnomaly: '系统时间不对，调准后再领',
  checkInClaimButton: (day: number) => `领取第 ${day} 天`,
  checkInTomorrowButton: '明天再来',
  petFeedMaxed: '已经满心啦',
  petFeedEmpty: '没有小鱼干啦，过关或签到领',
  petPolaroidBtn: '拍立得',
  petGoPlayUnlock: '闯关解锁',
  petUnlockDaily: (count: number) => `通 ${count} 次今日残局解锁`,
  petUnlockMain: (lv: number) => `通第 ${lv} 关解锁`,
  petUnlockCheckIn: '签到第 7 天解锁',

  // 关卡状态与解锁短签
  levelDailyPlay: '挑战',
  levelDailyReplay: '再来一局',
  levelCleared: '已通',
  levelCruxBadge: '急',
  skinLockCheckIn: '签 3 天',
  skinLockLevel: (lv: number) => `通 ${lv} 关`,
  skinEquippedToast: (name: string) => `已换上「${name}」`,
  stampEquippedToast: (name: string) => `印章已换「${name}」`,

  // 媒体导出提示
  saveReceiptOk: '面单已存相册',
  savePolaroidOk: '拍立得已存相册',
  saveNoPermission: '没开相册权限，长按图片就能存',
  saveDownloadStarted: '图片已开始保存',
} as const;
