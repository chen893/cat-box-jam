import type { UpgradeDef, UpgradeId } from './types.ts';

/**
 * 9 Combat Build Upgrades + 3 Progressive Weapon Unlock/Evolution Armory Cards!
 */
export const UPGRADE_CATALOG: readonly UpgradeDef[] = [
  // === Progressive In-Run Weapon Overclock Evolutions (T1 -> T2 -> T3) ===
  {
    id: 'weapon_pistol',
    archetype: 'weapon',
    archetypeLabel: '局内超频',
    name: '星火双铳',
    tag: '手枪超频',
    descLv1: '解锁局内试用：高机动连射',
    descLv2: 'T2 超频：双发并射 + 强穿透',
    descLv3: 'T3 觉醒：过载分裂追踪星弹',
    weaponId: 'pistol',
    accent: 'jade',
  },
  {
    id: 'weapon_shotgun',
    archetype: 'weapon',
    archetypeLabel: '局内超频',
    name: '裂穹散弹炮',
    tag: '散弹超频',
    descLv1: '解锁局内试用：5发近距破崖喷',
    descLv2: 'T2 超频：7发龙息宽扇重击',
    descLv3: 'T3 觉醒：近距震荡波轰飞群敌',
    weaponId: 'shotgun',
    accent: 'gold',
  },
  {
    id: 'weapon_railgun',
    archetype: 'weapon',
    archetypeLabel: '局内超频',
    name: '棱镜磁轨枪',
    tag: '磁轨超频',
    descLv1: '解锁局内试用：4穿透激光磁轨',
    descLv2: 'T2 超频：命中必触发连锁电弧',
    descLv3: 'T3 觉醒：末端微型坍缩爆破',
    weaponId: 'railgun',
    accent: 'violet',
  },

  // === Barrage Archetype ===
  {
    id: 'multishot',
    archetype: 'barrage',
    archetypeLabel: '弹幕',
    name: '散射星火',
    tag: '子弹 ×3',
    descLv1: '3 发扇形弹幕',
    descLv2: '5 发宽幅弹幕',
    accent: 'jade',
  },
  {
    id: 'ricochet_prism',
    archetype: 'barrage',
    archetypeLabel: '弹幕',
    name: '棱镜弹射',
    tag: '自动折射',
    descLv1: '命中弹射 1 敌',
    descLv2: '连续弹射 2 敌',
    accent: 'jade',
  },
  {
    id: 'homing_missiles',
    archetype: 'barrage',
    archetypeLabel: '弹幕',
    name: '追星飞弹',
    tag: '自动追踪',
    descLv1: '每3射 +2 飞弹',
    descLv2: '每2射 +3 飞弹',
    accent: 'jade',
  },

  // === Storm Archetype ===
  {
    id: 'chain_lightning',
    archetype: 'storm',
    archetypeLabel: '雷爆',
    name: '连锁电弧',
    tag: '闪电跳劈',
    descLv1: '跳劈 3 名敌人',
    descLv2: '跳劈 5 名敌人',
    accent: 'violet',
  },
  {
    id: 'black_hole_grenade',
    archetype: 'storm',
    archetypeLabel: '雷爆',
    name: '奇点黑洞',
    tag: '聚怪轰崖',
    descLv1: '聚怪 → 轰下悬崖',
    descLv2: '范围+25% 伤害×2',
    accent: 'violet',
  },
  {
    id: 'explosive_chain',
    archetype: 'storm',
    archetypeLabel: '雷爆',
    name: '爆裂连锁',
    tag: '击杀连爆',
    descLv1: '击杀/强弹爆破',
    descLv2: '大范围连环爆破',
    accent: 'crimson',
  },

  // === Blade Archetype ===
  {
    id: 'gale_slash',
    archetype: 'blade',
    archetypeLabel: '斩崖',
    name: '飓风斩波',
    tag: '超大击退',
    descLv1: '斩距+40% 击退×1.6',
    descLv2: '斩距+60% 击退×2',
    accent: 'gold',
  },
  {
    id: 'parry_nova',
    archetype: 'blade',
    archetypeLabel: '斩崖',
    name: '星暴反制',
    tag: '弹反反杀',
    descLv1: '弹反满盾 +5飞弹',
    descLv2: '刷雷CD +8飞弹',
    accent: 'gold',
  },
  {
    id: 'wall_quake',
    archetype: 'blade',
    archetypeLabel: '斩崖',
    name: '碎壁震荡',
    tag: '撞墙晕眩',
    descLv1: '撞墙/碎物 震晕',
    descLv2: '震荡波附带落雷',
    accent: 'gold',
  },
];

export function getUpgradeDef(id: UpgradeId): UpgradeDef {
  return UPGRADE_CATALOG.find((u) => u.id === id) ?? UPGRADE_CATALOG[0]!;
}
