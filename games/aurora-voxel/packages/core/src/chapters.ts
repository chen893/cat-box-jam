import type { BossId, ChapterId, ChapterInfo } from './types.ts';

export const CHAPTER_IDS: readonly ChapterId[] = [1, 2, 3, 4, 5];

export const BOSS_IDS: readonly BossId[] = [
  'bronze_colossus',
  'glaze_toad',
  'gale_manta',
  'mirror_crane',
  'celestial_kiln_lord',
];

export const CHAPTER_INFO: Record<ChapterId, ChapterInfo> = {
  1: {
    id: 1,
    shortTab: '①赤铜',
    name: '赤铜前哨',
    subtitle: '暖暮铜阶 · 碎墙破崖',
    hazardKind: 'breakable_parapet',
    hazardLabel: '脆壁破崖 + 引爆火盆',
    bossId: 'bronze_colossus',
    bossName: '赤铜守窑像',
    bossCounterHint: '弹反黄球震碎前盾 · 绕背猛击炉心',
    recommendedPower: 260,
    rewardMult: 1.0,
    multLabel: '1.0×',
    zoneTitles: ['赤铜启明阶', '锻火双廊堡', '青铜断崖环', '守窑赤铜坛'],
  },
  2: {
    id: 2,
    shortTab: '②熔釉',
    name: '熔釉双炉',
    subtitle: '黑曜熔海 · 导火釉槽',
    hazardKind: 'glaze_fuse',
    hazardLabel: '导火釉槽 · 0.5s串联轰炸',
    bossId: 'glaze_toad',
    bossName: '双腹陶蟾',
    bossCounterHint: '吸气时引爆火盆吞火破防',
    recommendedPower: 340,
    rewardMult: 1.25,
    multLabel: '1.25×',
    zoneTitles: ['黑曜焙釉台', '熔釉双炉堡', '流火炙环岛', '双腹琉璃窟'],
  },
  3: {
    id: 3,
    shortTab: '③裂风',
    name: '裂风星环',
    subtitle: '翡翠苍穹 · 侧风推崖',
    hazardKind: 'wind_lane',
    hazardLabel: '裂风横推带 · 柱后背风遮蔽',
    bossId: 'gale_manta',
    bossName: '悬帆星鳐',
    bossCounterHint: '碎压舱晶核或弹反落锚露腹',
    recommendedPower: 430,
    rewardMult: 1.55,
    multLabel: '1.55×',
    zoneTitles: ['白玉迎风阶', '双翼风蚀堡', '裂风内环渊', '悬帆栖风坛'],
  },
  4: {
    id: 4,
    shortTab: '④镜潮',
    name: '镜潮窑海',
    subtitle: '紫银星璇 · 折镜穿障',
    hazardKind: 'mirror_panel',
    hazardLabel: '折射镜板阵 · 弹反折线穿障',
    bossId: 'mirror_crane',
    bossName: '折镜圣鹤',
    bossCounterHint: '弹反黄球或借折镜碎镜翼锁',
    recommendedPower: 530,
    rewardMult: 1.9,
    multLabel: '1.90×',
    zoneTitles: ['紫晶映月台', '棱镜双潮堡', '幻银碎镜环', '千折圣鹤庭'],
  },
  5: {
    id: 5,
    shortTab: '⑤天衡',
    name: '天衡神枢',
    subtitle: '鎏金深空 · 配重倾炉',
    hazardKind: 'balance_plate',
    hazardLabel: '天衡配重板 · 倾梁压炉喷火',
    bossId: 'celestial_kiln_lord',
    bossName: '天衡窑主',
    bossCounterHint: '踩配重板压低炉心 · 弹反锁横梁',
    recommendedPower: 650,
    rewardMult: 2.35,
    multLabel: '2.35×',
    zoneTitles: ['鎏金司辰阶', '天衡双秤堡', '神枢星轨环', '天衡主宰殿'],
  },
};

export function clampChapterId(raw: number): ChapterId {
  const n = Math.floor(Number.isFinite(raw) ? raw : 1);
  if (n <= 1) return 1;
  if (n === 2) return 2;
  if (n === 3) return 3;
  if (n === 4) return 4;
  return 5;
}

export function getChapterInfo(chapter: number): ChapterInfo {
  return CHAPTER_INFO[clampChapterId(chapter)];
}
