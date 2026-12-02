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
  /** 对应的盘面基础色系（用于声音与面单配色） */
  breed: CatBreedId;
  pattern: CoatPatternKind;
  unlockCompletedLevels: number;
  /** 7 日签到第 7 天限定解锁 */
  exclusiveSource?: 'checkin_day7';
  /** 替代解锁路径：累计通关指定次数每日残局 */
  unlockDailyClears?: number;
  /** 撸猫房满心所需爱心数（3–5 颗，1 鱼干 = 1 颗爱心） */
  heartsRequired?: number;
  furBaseHex: string;
  furShadowHex: string;
  furAccentHex: string;
  furSecondaryHex?: string;
  earInnerHex: string;
  eyeLeftHex: string;
  eyeRightHex: string;
  swatchPrimaryHex: string;
  swatchSecondaryHex: string;
  swatchTertiaryHex?: string;
  gagBubbleText: string;
  receiptRemark: string;
}

/**
 * 15 只猫咪图鉴（纯单机闯关 + 每日残局 + 7 日签到解锁，零假社交）
 */
export const LOUNGE_CATS: readonly LoungeCatSpec[] = [
  {
    id: 'orange_tabby',
    name: '大橘',
    tagline: '有点挤，但能装下',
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
    gagBubbleText: '呼噜呼噜，刚刚好',
    receiptRemark: '箱子刚够塞下双下巴',
  },
  {
    id: 'cow_cat',
    name: '奶牛',
    tagline: '拆箱最积极的一只',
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
    gagBubbleText: '再不封箱我就溜了',
    receiptRemark: '开箱前请扶好盖子',
  },
  {
    id: 'void_cat',
    name: '玄猫',
    tagline: '关灯就只剩两只眼',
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
    gagBubbleText: '别关灯，我还在箱里',
    receiptRemark: '暗处两颗黄灯笼已就位',
  },
  {
    id: 'calico_cat',
    name: '三花',
    tagline: '专挑最小的箱子挤',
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
    gagBubbleText: '小两号也能钻进去',
    receiptRemark: '明明小两号偏要硬挤',
  },
  {
    id: 'siamese_cat',
    name: '暹罗',
    tagline: '天冷就糊的挖煤小猫',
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
    gagBubbleText: '脸黑不是烤焦啦',
    receiptRemark: '纸箱暖和，不想出来',
  },
  {
    id: 'orange_white',
    name: '橘白',
    tagline: '软糯糯的橘帽小团子',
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
    gagBubbleText: '揣好手手准备睡觉',
    receiptRemark: '刚揣好手手就封箱了',
  },
  {
    id: 'silver_shaded',
    name: '银渐层',
    tagline: '圆滚滚的毛绒小汤圆',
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
    gagBubbleText: '毛刚梳好，轻点摸',
    receiptRemark: '软乎乎一团，轻拿轻放',
  },
  {
    id: 'british_blue',
    name: '蓝猫',
    tagline: '腮帮圆圆的蓝胖子',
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
    gagBubbleText: '底盘太稳，推不动',
    receiptRemark: '偏重，建议双手捧箱',
  },
  {
    id: 'lihua_tabby',
    name: '狸花',
    tagline: '神气十足的巡逻小猫',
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
    gagBubbleText: '今天准你多摸两下',
    receiptRemark: '巡完纸箱顺路躺平',
  },
  {
    id: 'ragdoll_cat',
    name: '布偶',
    tagline: '一摸就瘫的软绵小猫',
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
    gagBubbleText: '摊平了，随便rua',
    receiptRemark: '一进箱就摊成一团云',
  },
  {
    id: 'tortie_cat',
    name: '玳瑁',
    tagline: '花纹独一无二的小家伙',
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
    gagBubbleText: '花色不重样，别摸乱',
    receiptRemark: '独版花色，请备冻干',
  },
  {
    id: 'cream_puff',
    name: '奶油',
    tagline: '软乎乎的奶黄小毛球',
    breed: 'orange',
    pattern: 'cream',
    unlockCompletedLevels: 36,
    furBaseHex: '#FBE5B8',
    furShadowHex: '#EBC98E',
    furAccentHex: '#D8A65E',
    earInnerHex: '#FFA4B8',
    eyeLeftHex: '#F4A940',
    eyeRightHex: '#F4A940',
    swatchPrimaryHex: '#FBE5B8',
    swatchSecondaryHex: '#D8A65E',
    gagBubbleText: '软软的，别压扁啦',
    receiptRemark: '软绵绵一团，切勿倒置',
  },
  {
    id: 'snow_oddeye',
    name: '雪球',
    tagline: '蓝黄鸳鸯眼的纯白小猫',
    breed: 'cow',
    pattern: 'white_oddeye',
    unlockCompletedLevels: 42,
    unlockDailyClears: 3,
    furBaseHex: '#FFFFFF',
    furShadowHex: '#ECEEF2',
    furAccentHex: '#D8DDE6',
    earInnerHex: '#FFA2BC',
    eyeLeftHex: '#74D7FF',
    eyeRightHex: '#FFD55C',
    swatchPrimaryHex: '#FFFFFF',
    swatchSecondaryHex: '#74D7FF',
    swatchTertiaryHex: '#FFD55C',
    gagBubbleText: '一蓝一黄，看清啦',
    receiptRemark: '纯白毛球，容易粘猫毛',
  },
  {
    id: 'lucky_koi',
    name: '招财锦鲤',
    tagline: '自带红金斑纹的好运猫',
    breed: 'orange',
    pattern: 'lucky_koi',
    unlockCompletedLevels: 50,
    unlockDailyClears: 5,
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
    gagBubbleText: '摸一下，下一关更顺',
    receiptRemark: '顺顺当当，一把装箱',
    heartsRequired: 5,
  },
  {
    id: 'peach_mochi',
    name: '蜜桃奶酥',
    tagline: '7 日签到解锁的粉糯小猫',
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
    gagBubbleText: '连签 7 天，跟你回家啦',
    receiptRemark: '甜糯蜜桃团，已装箱',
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

export function getTotalHeartsToMaxAllCats(): number {
  let total = 0;
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    total += getCatHeartsRequired(LOUNGE_CATS[i]!.id);
  }
  return total;
}

export function normalizeLoungeCatId(value: unknown): LoungeCatId | null {
  if (typeof value !== 'string') return null;
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    if (LOUNGE_CATS[i]!.id === value) {
      return LOUNGE_CATS[i]!.id;
    }
  }
  return null;
}

export function getLoungeCatSpec(id: LoungeCatId): LoungeCatSpec {
  for (let i = 0; i < LOUNGE_CATS.length; i++) {
    if (LOUNGE_CATS[i]!.id === id) {
      return LOUNGE_CATS[i]!;
    }
  }
  return LOUNGE_CATS[0]!;
}

export function isLoungeCatId(value: unknown): value is LoungeCatId {
  return normalizeLoungeCatId(value) !== null;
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
  if (
    typeof spec.unlockDailyClears === 'number' &&
    completedDailyCount >= spec.unlockDailyClears
  ) {
    return true;
  }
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
