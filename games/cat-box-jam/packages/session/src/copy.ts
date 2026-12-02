/**
 * 跨端共享玩家可见文案表（H5 Web / 小红书 / 微信小游戏统一读取，消除多壳叫法漂移与后台报错腔）
 */
export const GAME_COPY = {
  gameTitle: '猫猫钻纸箱',

  // 模式与导航（统一称呼，禁止同端出现多种叫法）
  dailyModeName: '今日残局',
  dailyModeShort: '残局',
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
  modalPolaroidTitle: '猫猫拍立得',
  modalDeadEndTitle: '猫垫挤爆啦！',

  // 局内操作与短提示（<= 12 字口语）
  propUndo: '撤回',
  propEvacuate: '腾位',
  propHint: '提示',
  toastUndoLimit: '本关撤回用完啦',
  toastUndoEmpty: '还没走过步哦',
  toastEvacuateLimit: '本关腾位用完啦',
  toastEvacuateEmpty: '猫垫现在是空的',
  toastHintNone: '这局先试试重开吧',
  toastDailyQuotaEmpty: '今天免费次数用完啦',
  toastActionUnavailable: '现在用不了这个道具',
  toastSixthSlotUnavailable: '第 6 格还不能开哦',
  toastRestartConfirm: '再点一次重开本关',
  toastRestartStreakWarn: (streak: number) => `再点重开会断 ${streak} 连胜`,
  toastSwitchLevelStreakWarn: (streak: number) => `切关会断 ${streak} 连胜，再点确认`,

  // 复活与失败弹窗
  deadEndRetry: '重玩本关',
  deadEndRetryStreak: (streak: number) => `断 ${streak} 连胜重玩`,
  deadEndShareHelp: '喊好友帮忙',
  deadEndNoReviveLimit: '本关救场用完啦，重来一把吧',
  deadEndNoQuota: '今天免费救场用完啦，重来一把吧',
  deadEndUnsolvable: '这局救不了啦，重来一把吧',
  deadEndReviveFailed: '这招行不通，换个法子或重开吧',
  deadEndStreakHint: (streak: number) => `救场可保住 ${streak} 连胜`,

  // 胜利与分享
  victoryShareReceipt: '晒面单',
  victoryHighlightTag: '高光',
  victoryNextMain: '下一关',
  victoryReturnMain: '回主线',
  victoryReturnMine: '回我的关卡',
  victoryAllClearNext: '玩今日残局',
  victoryCopyChallenge: '复制挑战',
  victorySaveReceipt: '保存面单',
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
