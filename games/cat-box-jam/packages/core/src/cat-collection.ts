import type { CatBreedId } from './types.ts';

export type LoungeCatId =
  | 'orange_tabby'
  | 'cow_cat'
  | 'void_cat'
  | 'calico_cat'
  | 'siamese_cat'
  | 'orange_white'
  | 'silver_shaded'
  | 'british_blue'
  | 'lihua_tabby'
  | 'ragdoll_cat'
  | 'tortie_cat'
  | 'cream_puff'
  | 'snow_oddeye'
  | 'lucky_koi'
  | 'peach_mochi';

export type LoungeChonkLevel = 'slim' | 'normal' | 'chonk';

export type CoatPatternKind =
  | 'orange_tabby'
  | 'cow'
  | 'void'
  | 'calico'
  | 'siamese'
  | 'orange_white'
  | 'silver_shaded'
  | 'solid_blue'
  | 'lihua'
  | 'ragdoll'
  | 'tortie'
  | 'cream'
  | 'white_oddeye'
  | 'lucky_koi'
  | 'peach_mochi';

export interface LoungeCatSpec {
  id: LoungeCatId;
  name: string;
  tagline: string;
  /** 对应的盘面基础色系（用于声音/面单兼容） */
  breed: CatBreedId;
  pattern: CoatPatternKind;
  unlockCompletedLevels: number;
  /** 7 日驿站迎客签第 7 天限定解锁，不与主线进度冲突 */
  exclusiveSource?: 'checkin_day7';
  /** 支持通过完成任意每日残局解锁的替代路径 */
  unlockWithDaily?: boolean;
  /** 支持通过好友互助礼盒提前解锁（如 3 位好友解锁限定招财锦鲤） */
  unlockWithShareFriends?: number;
  /** 撸猫房极轻爱心满心上限（3–5 颗，1 小鱼干 = 1 颗爱心，满心解锁专属印章） */
  heartsRequired?: number;
  furBaseHex: string;
  furShadowHex: string;
  furAccentHex: string;
  furSecondaryHex?: string;
  earInnerHex: string;
  eyeLeftHex: string;
  eyeRightHex: string;
  /** 底部圆形花色切换点的纯色/双色标识 */
  swatchPrimaryHex: string;
  swatchSecondaryHex: string;
  swatchTertiaryHex?: string;
  gagBubbleText: string;
  knockBubbleText: string;
  receiptRemark: string;
}

/**
 * 14 种猫咪花色图鉴（跨全 6 章 60 关平滑收集 + 每日残局 + 好友互助双轨解锁）：
 * - 初始解锁 3 种经典花色（大橘/奶牛/玄猫），打开猫窝就能随手切换撸猫；
 * - 其余 11 种覆盖第 1 章至第 6 章（Lv.1 / 3 / 6 / 10 / 15 / 20 / 25 / 30 / 38 / 48或残局 / 60或3好友）。
 */
export const LOUNGE_CATS: readonly LoungeCatSpec[] = [
  {
    id: 'orange_tabby',
    name: '大橘',
    tagline: '十个橘猫九个胖，还有一个压塌箱',
    breed: 'orange',
    pattern: 'orange_tabby',
    unlockCompletedLevels: 0,
    furBaseHex: '#F7B45C',
    furShadowHex: '#E5973C',
    furAccentHex: '#C96F1A',
    earInnerHex: '#FF9EB5',
    eyeLeftHex: '#FFE278',
    eyeRightHex: '#FFE278',
    swatchPrimaryHex: '#F7B45C',
    swatchSecondaryHex: '#C96F1A',
    gagBubbleText: '已摊成 10 斤橘味吐司',
    knockBubbleText: '别敲箱子，双下巴在震！',
    receiptRemark: '大橘亲签：箱子刚够塞下双下巴',
  },
  {
    id: 'cow_cat',
    name: '奶牛',
    tagline: '猫中哈士奇，拆箱第一名',
    breed: 'cow',
    pattern: 'cow',
    unlockCompletedLevels: 0,
    furBaseHex: '#FAF7F2',
    furShadowHex: '#E9E2D8',
    furAccentHex: '#2C2E35',
    earInnerHex: '#FFA6BC',
    eyeLeftHex: '#B6F27E',
    eyeRightHex: '#B6F27E',
    swatchPrimaryHex: '#FAF7F2',
    swatchSecondaryHex: '#2C2E35',
    gagBubbleText: '手速太慢，本喵要开始跑酷了',
    knockBubbleText: '谁敲箱！准备迎战！',
    receiptRemark: '奶牛亲签：拆箱前请做好心理准备',
  },
  {
    id: 'void_cat',
    name: '玄猫',
    tagline: '关灯自动隐身的夜班煤球',
    breed: 'void',
    pattern: 'void',
    unlockCompletedLevels: 0,
    furBaseHex: '#353142',
    furShadowHex: '#23202D',
    furAccentHex: '#181520',
    earInnerHex: '#7B5F6B',
    eyeLeftHex: '#FFE359',
    eyeRightHex: '#FFE359',
    swatchPrimaryHex: '#2B2836',
    swatchSecondaryHex: '#FFE359',
    gagBubbleText: '一团会自己升温的液态煤球',
    knockBubbleText: '别晃，黑芝麻要洒出来了',
    receiptRemark: '玄猫亲签：暗处两颗黄灯笼已核验',
  },
  {
    id: 'calico_cat',
    name: '三花',
    tagline: '精致富贵花，专挑小鞋盒挤',
    breed: 'calico',
    pattern: 'calico',
    unlockCompletedLevels: 1,
    furBaseHex: '#FFF8EE',
    furShadowHex: '#EFE2CE',
    furAccentHex: '#E67A32',
    furSecondaryHex: '#332C2A',
    earInnerHex: '#FF9FB8',
    eyeLeftHex: '#FFD97A',
    eyeRightHex: '#FFD97A',
    swatchPrimaryHex: '#FFF8EE',
    swatchSecondaryHex: '#E67A32',
    swatchTertiaryHex: '#332C2A',
    gagBubbleText: '鞋盒小两号，已自动液化适配',
    knockBubbleText: '轻点敲，三花要溢出来了！',
    receiptRemark: '三花亲签：明明小两号偏要硬挤',
  },
  {
    id: 'siamese_cat',
    name: '暹罗',
    tagline: '天越冷越糊的挖煤工',
    breed: 'siamese',
    pattern: 'siamese',
    unlockCompletedLevels: 3,
    furBaseHex: '#F4E7D4',
    furShadowHex: '#E2D0B6',
    furAccentHex: '#4E392C',
    earInnerHex: '#7A5B4C',
    eyeLeftHex: '#7CE4FF',
    eyeRightHex: '#7CE4FF',
    swatchPrimaryHex: '#F4E7D4',
    swatchSecondaryHex: '#4E392C',
    gagBubbleText: '再摸两下脸就要烤焦啦',
    knockBubbleText: '别催，键盘已帮你按 Ctrl+S',
    receiptRemark: '暹罗亲签：焦糖挖煤工验货放行',
  },
  {
    id: 'orange_white',
    name: '橘白',
    tagline: '头戴橘帽的软糯糯米糍',
    breed: 'orange',
    pattern: 'orange_white',
    unlockCompletedLevels: 6,
    furBaseHex: '#FFF9F0',
    furShadowHex: '#EEE2D1',
    furAccentHex: '#F29A42',
    earInnerHex: '#FFA4BA',
    eyeLeftHex: '#FFE07A',
    eyeRightHex: '#FFE07A',
    swatchPrimaryHex: '#FFF9F0',
    swatchSecondaryHex: '#F29A42',
    gagBubbleText: '一半橘皮一半奶冻，完美配比',
    knockBubbleText: '刚揣好手手，不许捣乱！',
    receiptRemark: '橘白亲签：内含半糖橘子奶冻',
  },
  {
    id: 'silver_shaded',
    name: '银渐层',
    tagline: '自带柔光滤镜的毛绒汤圆',
    breed: 'cow',
    pattern: 'silver_shaded',
    unlockCompletedLevels: 10,
    furBaseHex: '#F2F4F7',
    furShadowHex: '#D7DCE3',
    furAccentHex: '#8E98A8',
    earInnerHex: '#F4A6B8',
    eyeLeftHex: '#7BE0A0',
    eyeRightHex: '#7BE0A0',
    swatchPrimaryHex: '#EFF2F6',
    swatchSecondaryHex: '#8E98A8',
    gagBubbleText: '毛毛已蓬松至 200%',
    knockBubbleText: '轻点，刚梳好的银背毛！',
    receiptRemark: '银渐层亲签：贵宾级毛绒圆球件',
  },
  {
    id: 'british_blue',
    name: '蓝猫',
    tagline: '发腮界的蓝灰色实心秤砣',
    breed: 'siamese',
    pattern: 'solid_blue',
    unlockCompletedLevels: 15,
    furBaseHex: '#838FA3',
    furShadowHex: '#697488',
    furAccentHex: '#566073',
    earInnerHex: '#C59AA8',
    eyeLeftHex: '#F9B94E',
    eyeRightHex: '#F9B94E',
    swatchPrimaryHex: '#838FA3',
    swatchSecondaryHex: '#566073',
    gagBubbleText: '腮帮肉已超出纸箱承重上限',
    knockBubbleText: '敲不动，本喵底盘太稳',
    receiptRemark: '蓝猫亲签：超重蓝胖子请双手捧箱',
  },
  {
    id: 'lihua_tabby',
    name: '狸花',
    tagline: '中华田园战神，巡仓保安队长',
    breed: 'orange',
    pattern: 'lihua',
    unlockCompletedLevels: 20,
    furBaseHex: '#B6956C',
    furShadowHex: '#967650',
    furAccentHex: '#4A3623',
    earInnerHex: '#D7949A',
    eyeLeftHex: '#B4E86B',
    eyeRightHex: '#B4E86B',
    swatchPrimaryHex: '#B6956C',
    swatchSecondaryHex: '#4A3623',
    gagBubbleText: '保安队长今天准你多撸三下',
    knockBubbleText: '谁在动仓库货箱！',
    receiptRemark: '狸花亲签：全仓安保核验无误',
  },
  {
    id: 'ragdoll_cat',
    name: '布偶',
    tagline: '一摸就瘫成一滩云朵的仙女猫',
    breed: 'calico',
    pattern: 'ragdoll',
    unlockCompletedLevels: 25,
    furBaseHex: '#FBF7F0',
    furShadowHex: '#E9DFD2',
    furAccentHex: '#7A5B47',
    earInnerHex: '#F6A7BC',
    eyeLeftHex: '#7BD4FF',
    eyeRightHex: '#7BD4FF',
    swatchPrimaryHex: '#FBF7F0',
    swatchSecondaryHex: '#7A5B47',
    swatchTertiaryHex: '#7BD4FF',
    gagBubbleText: '已融化为高纯度棉花糖',
    knockBubbleText: '哎呀，被震得翻了个软肚皮',
    receiptRemark: '布偶亲签：含高纯度云朵仙气',
  },
  {
    id: 'tortie_cat',
    name: '玳瑁',
    tagline: '每只都是绝版配色的焦糖拿铁',
    breed: 'void',
    pattern: 'tortie',
    unlockCompletedLevels: 30,
    furBaseHex: '#3A2E2A',
    furShadowHex: '#271E1B',
    furAccentHex: '#E58A3C',
    furSecondaryHex: '#F5C469',
    earInnerHex: '#B87C7A',
    eyeLeftHex: '#F7C948',
    eyeRightHex: '#F7C948',
    swatchPrimaryHex: '#3A2E2A',
    swatchSecondaryHex: '#E58A3C',
    swatchTertiaryHex: '#F5C469',
    gagBubbleText: '焦糖玛奇朵已被揉匀',
    knockBubbleText: '限量版花纹不许乱晃！',
    receiptRemark: '玳瑁亲签：全球孤品花色特快件',
  },
  {
    id: 'cream_puff',
    name: '奶油',
    tagline: '刚出炉的软乎乎法式奶黄包',
    breed: 'orange',
    pattern: 'cream',
    unlockCompletedLevels: 38,
    furBaseHex: '#FBE5B8',
    furShadowHex: '#EBC98E',
    furAccentHex: '#D8A65E',
    earInnerHex: '#FFA4B8',
    eyeLeftHex: '#F4A940',
    eyeRightHex: '#F4A940',
    swatchPrimaryHex: '#FBE5B8',
    swatchSecondaryHex: '#D8A65E',
    gagBubbleText: '软得像发酵过头的奶黄吐司',
    knockBubbleText: '晃一下要塌陷啦！',
    receiptRemark: '奶油亲签：刚出炉奶黄包轻拿轻放',
  },
  {
    id: 'snow_oddeye',
    name: '雪球',
    tagline: '蓝黄鸳鸯眼的限定纯白大掌柜',
    breed: 'cow',
    pattern: 'white_oddeye',
    unlockCompletedLevels: 48,
    unlockWithDaily: true,
    furBaseHex: '#FFFFFF',
    furShadowHex: '#ECEEF2',
    furAccentHex: '#D8DDE6',
    earInnerHex: '#FFA2BC',
    eyeLeftHex: '#74D7FF',
    eyeRightHex: '#FFD55C',
    swatchPrimaryHex: '#FFFFFF',
    swatchSecondaryHex: '#74D7FF',
    swatchTertiaryHex: '#FFD55C',
    gagBubbleText: '金牌大掌柜特批免检放行！',
    knockBubbleText: '雪球滚起来可是会粘毛的',
    receiptRemark: '雪球掌柜亲签：鸳鸯眼金牌特快',
  },
  {
    id: 'lucky_koi',
    name: '招财锦鲤',
    tagline: '金鳞护体，今日打包逢抽必顺',
    breed: 'orange',
    pattern: 'lucky_koi',
    unlockCompletedLevels: 60,
    unlockWithShareFriends: 3,
    furBaseHex: '#FFF6E6',
    furShadowHex: '#F3DFC1',
    furAccentHex: '#E8562A',
    furSecondaryHex: '#F4B429',
    earInnerHex: '#FF94A8',
    eyeLeftHex: '#FFD54A',
    eyeRightHex: '#FFD54A',
    swatchPrimaryHex: '#FFF6E6',
    swatchSecondaryHex: '#E8562A',
    swatchTertiaryHex: '#F4B429',
    gagBubbleText: '锦鲤附体，今天把把零翻车！',
    knockBubbleText: '摸一下好运直达 60 关！',
    receiptRemark: '招财锦鲤亲签：鸿运当头特快专递',
    heartsRequired: 5,
  },
  {
    id: 'peach_mochi',
    name: '蜜桃奶酥',
    tagline: '7日签限定 · 粉扑扑的草莓奶盖大福',
    breed: 'calico',
    pattern: 'peach_mochi',
    unlockCompletedLevels: 0,
    exclusiveSource: 'checkin_day7',
    heartsRequired: 5,
    furBaseHex: '#FFF5EE',
    furShadowHex: '#F3DFD3',
    furAccentHex: '#F29C8E',
    furSecondaryHex: '#F7C99E',
    earInnerHex: '#FF98B0',
    eyeLeftHex: '#F7B955',
    eyeRightHex: '#F7B955',
    swatchPrimaryHex: '#FFF5EE',
    swatchSecondaryHex: '#F29C8E',
    swatchTertiaryHex: '#F7C99E',
    gagBubbleText: '连签 7 天，本喵已熟透成蜜桃大福',
    knockBubbleText: '轻轻敲，桃味奶盖要晃出来啦！',
    receiptRemark: '蜜桃奶酥亲签：连签七日甜蜜特快',
  },
] as const;

export function getCatHeartsRequired(catId: LoungeCatId): number {
  const spec = getLoungeCatSpec(catId);
  if (typeof spec.heartsRequired === 'number') {
    return spec.heartsRequired;
  }
  if (spec.unlockCompletedLevels >= 30 || spec.exclusiveSource) {
    return 5;
  }
  if (spec.unlockCompletedLevels >= 10) {
    return 4;
  }
  return 3;
}

export const LOUNGE_CHONK_OPTIONS: readonly {
  id: LoungeChonkLevel;
  label: string;
  weightText: string;
}[] = [
  { id: 'slim', label: '苗条', weightText: '3.6kg' },
  { id: 'normal', label: '标准', weightText: '5.8kg' },
  { id: 'chonk', label: '煤气罐', weightText: '9.9kg' },
] as const;

export function normalizeLoungeCatId(value: unknown): LoungeCatId | null {
  if (typeof value !== 'string') return null;
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    if (LOUNGE_CATS[i].id === value) {
      return LOUNGE_CATS[i].id;
    }
  }
  return null;
}

export function getLoungeCatSpec(id: LoungeCatId): LoungeCatSpec {
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    if (LOUNGE_CATS[i].id === id) {
      return LOUNGE_CATS[i];
    }
  }
  return LOUNGE_CATS[0];
}

export function isLoungeCatId(value: unknown): value is LoungeCatId {
  return normalizeLoungeCatId(value) !== null;
}

export function isLoungeChonkLevel(value: unknown): value is LoungeChonkLevel {
  return value === 'slim' || value === 'normal' || value === 'chonk';
}

export function isLoungeCatUnlocked(
  catId: LoungeCatId,
  completedMainCount: number,
  completedDailyCount = 0,
  bonusUnlockedCats: readonly LoungeCatId[] = []
): boolean {
  if (bonusUnlockedCats.indexOf(catId) !== -1) return true;
  const spec = getLoungeCatSpec(catId);
  if (spec.exclusiveSource) return false;
  if (completedMainCount >= spec.unlockCompletedLevels) return true;
  if (spec.unlockWithDaily && completedDailyCount > 0) return true;
  return false;
}

export function getUnlockedLoungeCats(
  completedMainCount: number,
  completedDailyCount = 0,
  bonusUnlockedCats: readonly LoungeCatId[] = []
): LoungeCatSpec[] {
  return LOUNGE_CATS.filter((cat) =>
    isLoungeCatUnlocked(cat.id, completedMainCount, completedDailyCount, bonusUnlockedCats)
  );
}

export function getNextLockedLoungeCat(
  completedMainCount: number,
  completedDailyCount = 0,
  bonusUnlockedCats: readonly LoungeCatId[] = []
): LoungeCatSpec | null {
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    if (
      !isLoungeCatUnlocked(
        LOUNGE_CATS[i].id,
        completedMainCount,
        completedDailyCount,
        bonusUnlockedCats
      )
    ) {
      return LOUNGE_CATS[i];
    }
  }
  return null;
}
