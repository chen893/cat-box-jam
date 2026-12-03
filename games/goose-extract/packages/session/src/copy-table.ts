/**
 * Single cross-platform copy source of truth for 《暴躁大鹅摸金 (Goose Extract)》.
 * Hard redlines enforced by verify-pack.mjs:
 *  - Buttons: <= 2 CJK chars
 *  - Panel / Station / Item Titles: <= 4 CJK chars
 *  - Short Goal summaries: <= 12 CJK chars
 */
export const COPY_BUTTONS = {
  enter: '进入',
  continuePlay: '继续',
  restart: '重开',
  retry: '重来',
  toHideout: '回院',
  stash: '仓库',
  workbench: '整备',
  merchant: '黑市',
  mirror: '换装',
  deploy: '出发',
  busAlley: '货巷',
  freightYard: '南港',
  desertDepot: '沙站',
  snowOutpost: '雪岭',
  loot: '翻箱',
  openDoor: '开门',
  closeDoor: '关门',
  unlockDoor: '开锁',
  roll: '滚',
  reload: '换',
  grenade: '雷',
  cancel: '取消',
  map: '地图',
  sell: '出售',
  buy: '购买',
  clearJunk: '清仓',
  safeboxIn: '存入',
  safeboxOut: '取出',
  takeAll: '全收',
  confirm: '确认',
  upgrade: '升级',
  equip: '装备',
  equipped: '已装',
  owned: '已有',
  claim: '领取',
  done: '已满',
  optic: '瞄具',
  extMag: '扩匣',
  silencer: '消音',
  snow: '雪白',
  cream: '奶黄',
  charcoal: '炭灰',
  goldPlume: '金羽',
  steel: '钢盔',
  hardhat: '工帽',
  bucket: '桶帽',
  bossCrown: '金盔',
  nvg: '夜视',
  pellets5: '5弹',
  feather: '羽色',
  helmet: '头盔',
  boom: '爆!',
} as const;

export const COPY_TITLES = {
  gameTitle: '大鹅摸金',
  bag: '背包',
  safebox: '保险箱',
  stash: '仓库箱',
  workbench: '工作台',
  merchant: '黑市商鹅',
  mirror: '小镜子',
  deployGate: '出发门',
  deploySelect: '选图出发',
  minimap: '战术地图',
  paused: '已暂停',
  extracted: '安全撤离',
  defeated: '行动受挫',
  bagUpgrade: '扩格背囊',
  shotgunUpgrade: '短管霰弹',
  safeboxUpgrade: '保险扩格',
  stashUpgrade: '仓库扩容',
  shortRifle: '短步枪',
  pumpShotgun: '短霰弹',
  smg: '冲锋枪',
  dmr: '精步枪',
  armor1: '轻甲',
  armor2: '战甲',
  armor3: '重甲',
  bossCaptain: '保安队长',
  bossHarbor: '港务铁甲',
  bossBandit: '荒漠匪首',
  bossSniper: '雪岭猎手',
  readOnly: '只读',
  rotateHint: '横屏游玩',
  trophyWall: '藏品墙',
  petGosling: '小鹅仔',
} as const;

export const COPY_GOALS = {
  bringWrench: '大巴旁带回1把扳手',
  bringGold: '带出任意1件金物',
  killCaptain: '击败货巷保安队长',
  unlockFreightVault: '南港开启钥匙金库',
  killBandit: '击败荒漠匪首',
  killSniper: '击败雪岭猎手',
} as const;

export const COPY_COMPLIANCE = {
  ageBadge: '12+',
  healthNoticeLine1: '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。',
  healthNoticeLine2: '适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。',
  healthNoticeFull:
    '抵制不良游戏，拒绝盗版游戏。注意自我保护，谨防受骗上当。适度游戏益脑，沉迷游戏伤身。合理安排时间，享受健康生活。',
} as const;

export const COPY_SHARE = {
  appMessageTitle: '暴躁大鹅摸金：搜箱撤离',
  timelineTitle: '暴躁大鹅摸金：搜箱撤离',
} as const;

export const COPY_NOTICES = {
  pauseLootLossWarning: '回院/重开将丢失背包物资，保险箱保留',
  settlementReadOnlyNotice: '本局未保存',
} as const;
