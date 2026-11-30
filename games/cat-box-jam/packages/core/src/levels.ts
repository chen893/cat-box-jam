import { VERIFIED_DAILY_POOL } from './daily-pool.ts';
import { hashSeed } from './rng.ts';
import type {
  BoardCat,
  BoxCapacity,
  BoxSpec,
  CatBreedId,
  CatLength,
  CatTunnel,
  DifficultyTier,
  Direction,
  LevelDefinition,
} from './types.ts';

export interface LevelChapterMeta {
  readonly id: number;
  readonly name: string;
  readonly startLevel: number;
  readonly endLevel: number;
  readonly tagline: string;
}

export const LEVEL_CHAPTERS: readonly LevelChapterMeta[] = [
  { id: 1, name: '阳光初见', startLevel: 1, endLevel: 10, tagline: '基础封箱 · 呼呼睡猫' },
  { id: 2, name: '暗管分拣', startLevel: 11, endLevel: 20, tagline: '猫隧道 · 牛皮纸袋' },
  { id: 3, name: '胶带封印', startLevel: 21, endLevel: 30, tagline: '胶带锁猫 · 盲盒传送带' },
  { id: 4, name: '午夜快线', startLevel: 31, endLevel: 40, tagline: '8×9 全机关交锋' },
  { id: 5, name: '旗舰枢纽', startLevel: 41, endLevel: 50, tagline: '三洞齐发 · 高压周转' },
  { id: 6, name: '传奇总舵', startLevel: 51, endLevel: 60, tagline: '终极大师波浪试炼' },
] as const;

type CompactLevelTuple = readonly [
  number,
  string,
  string,
  number,
  number,
  number,
  number,
  string,
  string,
  string,
];

const CHAR_BREED: Record<string, CatBreedId> = {
  o: 'orange',
  c: 'calico',
  s: 'siamese',
  k: 'cow',
  v: 'void',
};

const CHAR_DIR: Record<string, Direction> = {
  U: 'up',
  D: 'down',
  L: 'left',
  R: 'right',
};

const TIERS: readonly DifficultyTier[] = ['breeze', 'standard', 'crux'];

function decodeLevel(row: CompactLevelTuple): LevelDefinition {
  const [n, title, subtitle, tierIdx, cols, rows, flags, boxesStr, catsStr, tunnelsStr] = row;
  const boxes: BoxSpec[] = boxesStr.split(',').map((token, idx) => ({
    id: `box-${idx + 1}`,
    color: CHAR_BREED[token[0]!]!,
    capacity: Number(token[1]) as BoxCapacity,
  }));

  const cats: BoardCat[] = catsStr.split('|').map((token, idx) => {
    const mod = token.slice(5);
    return {
      id: `c-${idx + 1}`,
      color: CHAR_BREED[token[0]!]!,
      length: Number(token[1]) as CatLength,
      direction: CHAR_DIR[token[2]!]!,
      head: { x: Number(token[3]), y: Number(token[4]) },
      sleeping: mod.includes('s'),
      paperBag: mod.includes('p'),
      taped: mod.includes('t'),
    };
  });

  const tunnels: CatTunnel[] = tunnelsStr
    ? tunnelsStr.split('|').map((entry, ti) => {
        const [meta, queueStr] = entry.split(':');
        const queue = queueStr
          ? queueStr.split(',').map((qTok, qi) => ({
              id: `tc-${ti + 1}-${qi + 1}`,
              color: CHAR_BREED[qTok[0]!]!,
              length: Number(qTok[1]) as CatLength,
            }))
          : [];
        return {
          id: `tunnel-${ti + 1}`,
          pos: { x: Number(meta![0]), y: Number(meta![1]) },
          direction: CHAR_DIR[meta![2]!]!,
          queue,
        };
      })
    : [];

  return {
    id: `lv-${String(n).padStart(2, '0')}`,
    levelNumber: n,
    title,
    subtitle,
    tier: TIERS[tierIdx] ?? 'standard',
    cols,
    rows,
    cats,
    tunnels,
    boxes,
    firstDeadEndFreeRevive: Boolean(flags & 1),
    blindConveyor: Boolean(flags & 2),
  };
}

const COMPACT_MAIN_LEVELS: readonly CompactLevelTuple[] = [
  [
    1,
    "初见瓦楞箱",
    "顺着猫头方向轻点，同色直飞入箱",
    0,
    6,
    7,
    0,
    "k2,c3,v2,c2",
    "k3R44|k2U42|c3L10|v3D05|c3L15|v2D14|c2R21|c2U22|c2D02",
    ""
  ],
  [
    2,
    "长短猫吐司",
    "1×2 与 1×3 混排，不论长短进箱皆占 1 坑",
    0,
    6,
    7,
    0,
    "c3,s2,v3,c2",
    "c2L46|c2R42|c3D55|s2R15|c3L24|v3R20|v3U01|v3R43|c2D13|s2L31",
    ""
  ],
  [
    3,
    "猫垫暂存术",
    "非当前色暂落猫垫，凑齐顺序自动吸入",
    0,
    6,
    7,
    0,
    "c3,o3,v3,o2",
    "c2U21|c2L23|c2L26|o3L32|o2U54|o3R35|v2D31|o2U40|v2U43|o2L46|v2U00",
    ""
  ],
  [
    4,
    "五垫红光试炼",
    "首触死局享限免救场，看准下箱配色",
    2,
    6,
    7,
    1,
    "o3,s3,c3,v3,o2",
    "o3U01|o2L41|o3U04|o3L35|s2L26|v3L12|c2R53|v2U13|s2L46|v2U33|c2L42|o2U23|s2L44|c2L40",
    ""
  ],
  [
    5,
    "连环封箱爽局",
    "清空挡路猫，体验一秒三连装满纸箱",
    0,
    6,
    7,
    0,
    "o3,c3,v2,c3,o2",
    "o2R36|o2U10|o3U12|c2D01|c3R51|c2U20|c2U15|o3D25|c3L32|v3L33|v2D35|c2R40|o2U54",
    ""
  ],
  [
    6,
    "十字交错猫阵",
    "纵横交错先拆外围，别把猫垫塞太满",
    1,
    7,
    8,
    0,
    "k3,s3,v3,c3,s3",
    "k3U10|k2U14|k3L35|s3L20|s3D52|s3R42|s2R26|v2U23|s2U01|v3R37|c2U03|c2D34|c2U43|v2U06|s2D65",
    ""
  ],
  [
    7,
    "嘘！呼呼睡猫",
    "Zzz 睡猫不能直点，邻格溜过或撞臀惊醒",
    0,
    6,
    7,
    0,
    "s3,o3,c3,v3,s2",
    "s2L02|s3U20|s2L32|o2D46|o2D34|o2L01|v2L06|c2L44s|v3R50|s2L43|c2L41|c2R10|v2U25|s2D56",
    ""
  ],
  [
    8,
    "撞臀起床气",
    "借路唤醒两只懒猫，顺序错一步就卡垫",
    1,
    7,
    8,
    0,
    "s3,v4,c3,k3,v3",
    "s2L16|s2L20|s2L40|v2L13|v3R54|k2D25|v2L33|v2U52s|k2R14|v2U35|c2L56|v3U61|c2R15s|c2D02|k2U21|v2U41",
    ""
  ],
  [
    9,
    "午睡连环困局",
    "三只睡猫护住要道，先计划唤醒路线",
    2,
    7,
    8,
    0,
    "v3,s4,k3,o4,k3",
    "v2L13|v2L44|v2U55s|s2R45|o2L37|s2L57|s2R15|o2D42|k2D63|k2D32|o2R16|k2D12s|k2D61s|k2D01|k2D22|s2L10|o2R40",
    ""
  ],
  [
    10,
    "初阶站长考核",
    "睡猫与四色大箱联手，赢下首批满贯面单",
    1,
    7,
    8,
    0,
    "v4,k3,c4,o3,c3",
    "v2R42|v2R22|v2U43|v2R13|k2U14|k3D27|c2L35|c2D02|o2L36|c2L56|o2R60|c2D21|c2D31s|o2L57s|c2D65|c2L51|k2D55",
    ""
  ],
  [
    11,
    "墙角暗管猫洞",
    "洞口前方一腾空，隧道猫咪自动钻出",
    0,
    7,
    8,
    0,
    "k3,c3,v3,o3,c3,k2",
    "k3R41|k3U34|k2D67|c2D15|c2D26|c3D24|v2L54|k2L10|c3D07|o2L55|v2R63|o2U01|o2U56|c2U11|k2R13",
    "40D:c2,v2"
  ],
  [
    12,
    "管道排队钻",
    "留心洞口剩余数字，别让新猫打乱节奏",
    1,
    7,
    8,
    0,
    "o3,s4,c3,k3,s3,k2",
    "o3L35|o2R46|o2D51|s2U42|s2U20|s2R26|c3L12|c2L24|k2R33|k2R13s|s3L07|k2U00|c2D11|s2L37|s2D31|k2U60",
    "65L:s2,k3"
  ],
  [
    13,
    "洞口打盹猫",
    "先叫醒洞口睡猫，才能放出暗管藏猫",
    1,
    7,
    8,
    0,
    "o4,v3,s3,c4,s3,o2",
    "o2L34|o2L27|o2D33|o2U45|v2R60|v2L47|s3R30|s2R22|s2L15|c2U00|o2L11|s2U02|s3L06s|c2R23|c2D56|s2L51s|o2D66",
    "64L:v2,c2"
  ],
  [
    14,
    "双洞涌猫潮",
    "暗管连续涌出四只猫，卡槽余量就是生命线",
    2,
    7,
    8,
    0,
    "v3,s4,k3,c4,o3,k3",
    "v2D22|v2L31|v2L51s|s3D65|s2L00|s2R45|k3L20|c2U36|o2U43|c2L50s|k2U13|s2U56|c2U16|o2U46|k2D06|c2D04",
    "02R:k2,k2,k2,o2"
  ],
  [
    15,
    "顺滑出洞爽局",
    "一路连消清隧道，喘口气享受丝滑封箱",
    0,
    7,
    8,
    0,
    "o3,k3,s4,c3,o3,c2",
    "o3U14|o3R61|o2U53|k2R45|k3R44|k2L26|c3D33|o2R56|o2D43|c2D23s|o2D21|c2U62|c2D03|s2R67|s2D01",
    "17U:s2,s2,c2"
  ],
  [
    16,
    "牛皮纸袋露尾",
    "纸袋猫前方清空才探头亮色，先探明再落子",
    0,
    7,
    8,
    0,
    "c3,o3,v3,k4,o3,c2",
    "c3D16|c2U50|c2D55|o2U11|o2U52p|o2L34|c3D42|v2R30|k3U62|k2R32|k2L03|o2R35|k2R31|c2L23p|o2U01|o2L27",
    "06R:v2,v2"
  ],
  [
    17,
    "盲盒猜猜看",
    "三只纸袋猫藏身阵中，先揭盖再配箱",
    1,
    7,
    8,
    0,
    "s4,o3,v4,k3,v3,o3",
    "s3U21|s2L31|s2U25|s2R37s|o2D44|o2L51|v2D36|v2D34|v2U55p|v2D17|v2D15|o2R13|o2U65p|v2D07|o2D05p|k2L00|k2L30",
    "02R:k2,o2,v2"
  ],
  [
    18,
    "纸袋与梦境",
    "睡猫、隧道与牛皮纸袋三线交汇",
    1,
    7,
    8,
    0,
    "c3,o4,v3,k4,s3,o3",
    "c2U41|c3D67|c2R12|o2R37|o3U03|o2U35|o2D64|s2U44|o2D56|s2L15|s2R16s|k2D24p|v2R60|v2R17|k2D14p|o2R20|v2D54s",
    "61L:o2,k2,k2"
  ],
  [
    19,
    "夜仓盲袋奇袭",
    "五色高密度封箱，每一步都要看清下箱",
    2,
    7,
    9,
    0,
    "s4,o3,c4,v3,k4,c3",
    "s2R37|s2R38|s2D25p|s3D22|o2L40|o3U41p|c2L35p|k2D33s|c2U61|v2R18|c2R64|o2U51|c2D14|c2R11|v2R56|k2L55|v2R12s",
    "07R:c2,k2,k2,c2"
  ],
  [
    20,
    "分拣总站大考",
    "第二章收官卡点，稳住 4/5 红光极限翻盘",
    2,
    8,
    9,
    0,
    "c3,v4,o4,k3,s4,c3",
    "c3L36|c3R27|c2L03|v3D53|v2D34|v2R42p|k2R12|k2D01p|k2R75|o3D45|v2R71|c2D31s|s2L64|s3L40s|c2L63p|o2R78",
    "76L:c2,o2,o2|28U:s2,s2"
  ],
  [
    21,
    "橙色封箱胶带",
    "胶带封印猫暂不可点，封满第 1 箱自动撕开",
    0,
    7,
    8,
    0,
    "k3,o3,c4,v3,k3,c3",
    "k2U23|k2U31|k2L25|o3D66|o3R47|o2U00|c3R46t|v3U60|c2L02|k2D42|k2D17|k2R50|v2D11|v2U51|c2U54t|c2D07",
    "03R:c2,c2,c2"
  ],
  [
    22,
    "先封首箱破局",
    "绕开胶带猫先凑齐第 1 箱，全场豁然开朗",
    1,
    7,
    9,
    0,
    "c3,k4,o3,s4,o3,s3",
    "c2D53|c2D37|c2D18|k3R51|k2U34t|k2D12|k2U44|o2D25t|s2D22|s3D06|s2U47|o2U00|o2L10|s3D68|o2L50t|s2D65s",
    "63L:o2,o2,s2,s2"
  ],
  [
    23,
    "胶带与瞌睡虫",
    "边唤醒睡猫边凑首箱，一举撕开三道封印",
    1,
    7,
    9,
    0,
    "k4,o3,s4,c3,v4,c3",
    "k2U50|k2D16|k3L36|k2R43|o2U54s|o3U23|s2U57|v2R48|c2U03t|s2R44p|c2U27|s2R45|v2U07|v2L37t|s2D13t|o2D67s|c2L32",
    "61L:c2,v2,c2,c2"
  ],
  [
    24,
    "撕带连消时刻",
    "首箱一封胶带全飞，畅快清场减压局",
    0,
    7,
    9,
    0,
    "s3,k4,o3,v4,s3,o3",
    "s2R25|s2R20|s2R51|k2U36|k3U52|k2D18|k2D07|v2L56s|s2L38|s2R22t|o2L58|s2L03|v2D44p|v2U00t|o2L57|o2R24",
    "05R:o2,o2,v2,o2"
  ],
  [
    25,
    "封印仓库重围",
    "四只封印猫卡住核心通道，考验两段规划",
    2,
    8,
    9,
    0,
    "s4,k3,v4,c4,o3,k4",
    "s2L11|s2D16|s2D13|s2R47|k2U72|k2U61|k3R63|v2L00t|k3R51p|k2L46|o2U33t|k2L44|c2R52p|o2L64t|v2L66t|c3R68s|k2D08s",
    "20D:v2,v2,o2|05R:c2,c2"
  ],
  [
    26,
    "神秘盲盒传送带",
    "仅预告当前与下 1 箱，后面藏着未知惊喜",
    0,
    7,
    9,
    2,
    "s3,k4,c3,v3,s4,v3",
    "s3L35|s2R50|s2L44|k2L42|k2R61|k2L38|k2L26|s2L11|s3R47s|s2L23t|v2R10|v2R17|v2R41p|v2L56|c2R53t|v2L58",
    "65L:v2,c2,c2,s2"
  ],
  [
    27,
    "雾中看箱配猫",
    "盲盒传送带下切忌贪心，给猫垫多留余地",
    1,
    7,
    9,
    2,
    "k3,o4,v4,s3,c4,k4",
    "k2L42|k2L21|k2L00s|o2R23|o2L20p|o3U46|o2L04s|k3U05|k2U54|c2U56|c3U24p|v2U16|c2D35t|s2D67|v2U27|s2R18|k2D65|s2U60t",
    "62L:v2,v2,k2,c2"
  ],
  [
    28,
    "双盲双袋迷阵",
    "纸袋猫遇上盲盒带，信息越少越要稳",
    1,
    8,
    9,
    2,
    "c4,o3,k4,v3,s4,o4",
    "c3L11|c2U24p|c2R60|c2L52|o2R67|o2U27|o2L33t|o2L68|k2U53s|v2R74|s2L34p|o2R46|o2U71|k2R40|o2R73t|s2R47t|v2D07s",
    "10D:k2,k2,s2|05R:s2,v2"
  ],
  [
    29,
    "快节奏流水线",
    "中盘顺滑小爽关，找回指尖连消韵律",
    0,
    7,
    9,
    2,
    "k3,s4,v3,o4,s4,k3",
    "k2D47|k2L14|k3U01|s2D23p|s3D43|s2L10|s2L06|o2L56|k2L11t|o2L53|s2D51|s2L05|s2L30|o2U60|k2D32|v2L08t|s2U64s",
    "67L:v2,v2,k2,o2"
  ],
  [
    30,
    "胶带盲仓总闸",
    "第三章终极卡点：五机关首次全员齐聚",
    2,
    8,
    9,
    2,
    "v4,s4,o3,k4,c4,s3,v3",
    "v2D23|v2D55|v2D48t|v2D53s|s2R72s|s2L06t|s2U66p|s2U12|c2D43|c2R17|v2U02|c2D33|k2D41|s2D31|c2D51p|v2R18|k2L05|k2U70|s2D76t",
    "20D:o2,o2,o2|74L:s2,k2,v2"
  ],
  [
    31,
    "午夜首班发车",
    "更大棋盘更长连消，稳步建立节奏",
    0,
    8,
    9,
    2,
    "s3,o4,c3,v4,s3,c4,o3",
    "s2L47|s3L11|s2R44|o2U35p|o2D43s|o2L67p|o2R76|c2R13|v2L06t|v2R14|o2R71|s2L00|s2L62t|c2L05|c2R75|c2U40|o2L08|v2R70",
    "58U:c2,s2,o2|20D:c2,v2,c2"
  ],
  [
    32,
    "回廊暗管交锋",
    "两条隧道同步补位，留意洞口配色",
    1,
    8,
    9,
    2,
    "k4,s3,v4,c3,o4,c4,s3",
    "k3L01|k3U14|k2U03|k2D68|s3D65|s2R45t|s2D54|v2D52p|o2R42s|c2U17p|c2L61|o2L37|s2L34t|c2R48|o2U73s|c2R43|s2R60|o2R40",
    "20D:v2,v2,v2,c2|06R:s2,c2,c2"
  ],
  [
    33,
    "五色长龙列阵",
    "五品种全数登场，合理留白保底猫垫",
    1,
    8,
    9,
    2,
    "k3,o4,v4,s3,c4,v3,s4",
    "k3R66|k2R22|k2U40|o2R21p|o2R47|o2R17|o2R74|v2D34t|s2U24t|s2R14s|s2R78|v2R15|c2R26t|c2R73|s2U00|v2R13p|s2L60s|v2L08",
    "58U:c2,v2,c2,v2|02R:s2,v2,s2"
  ],
  [
    34,
    "轻巧破袋连击",
    "先掀纸袋再连封两箱，解压缓冲局",
    0,
    8,
    9,
    2,
    "k4,v3,c3,o4,v3,k4,o3",
    "k3L11|k3U24p|k3U12|k2U16|v2L55|v2L54|v2L57p|c2L42|o2U72|k2L41|o2L56|o2U74|k2D62|v2U77t|o2R58s|k2R53|v2L08|o2R60t",
    "30D:c2,c2,v2|28U:o2,k2,o2"
  ],
  [
    35,
    "午夜急件堵车",
    "高危卡点！前 70% 顺风，残局一步定胜负",
    2,
    8,
    9,
    2,
    "v4,o4,k3,c4,s4,o4,k3",
    "v2R46|v3U22|v2D34s|v2L53p|o2L18t|o2U54p|o2U64|o2R67s|k2R27t|c3R26s|k2D31|s2D15|o2D74|s2D71t|o2R11|s2R10|k2D05p|o2R68",
    "48U:o2,c2,k2,c2|02R:s2,k2,c2,k2"
  ],
  [
    36,
    "静音夜班分拣",
    "三只睡猫分散四角，顺路全叫醒",
    1,
    8,
    9,
    2,
    "k3,s4,o4,v4,c3,o4,v3",
    "k3U14|k2L37|k2R62|s2U64p|s3L57t|s2L20t|s3D55|o2U02|o2L23|c2U34|o2U21s|v2U24p|o2D51s|o2U04|o2U70|v2L18t|v2U74s|v2R78",
    "06R:o2,v2,c2,v2|48U:v2,c2,o2"
  ],
  [
    37,
    "双层胶带密室",
    "四只封印猫压阵，首箱节奏是关键",
    1,
    8,
    9,
    2,
    "k4,v3,s4,c4,o4,c3,s4",
    "k3U23|k3L33s|k2U16|k2U61|v2L44t|v2U70t|v2D08|s3R51|s2D37t|c2R52|c2U26|o3L46p|o2U67t|s2U57p|s2R40s|c2L18|s2D77|c2U47",
    "05R:s2,o2,o2,s2|73L:c2,c2,c2,s2"
  ],
  [
    38,
    "纸袋盲盒秀",
    "四只牛皮纸袋等你逐一揭晓花色",
    1,
    8,
    9,
    2,
    "o4,k4,s3,c4,v3,o4,c4",
    "o3R44|o2R61|o2L31t|o2R75|k2D63|k2U47t|k2U76p|k2R16|s2R37s|o3R28p|c2R35|c2R15|v2R17p|v2L00|c2D33|o2R12|o2L20s|c2R13p",
    "04R:s2,s2,c2,c2|50D:c2,c2,o2,v2"
  ],
  [
    39,
    "晨光清仓快车",
    "冲刺前的小爽局，爽快装满七大箱",
    0,
    8,
    9,
    2,
    "o3,v4,c4,s3,o4,s4,v3",
    "o2L36|o2R24|o2U50|v2U66|v2D13t|v2D48|v2D43p|c2U10|s2D23|o2U40|c3D58t|v3U75|o2D53s|s2D21|s2R78|s2U00|v2U02p|v2D08",
    "38U:c2,o2,s2,o2|04R:s2,c2,s2"
  ],
  [
    40,
    "午夜盲线大考",
    "第四章守关卡点，挑战 27 只猫零失误",
    2,
    8,
    9,
    2,
    "c4,v4,o4,s3,k4,s4,v4",
    "c3L56|c2D54p|c2L18|c2D23|v2L02|v2D38t|v2D33p|v2D31|o2L10s|v2L40t|k2L41|s2L07t|k2R13s|s2L42p|s2U47s|k2D78|k2U71|s2R15t",
    "68U:o2,o2,o2,s2,v2|74L:v2,v2,s2,s2"
  ],
  [
    41,
    "旗舰仓启航",
    "二十六只主子列队，双深隧道陆续出动",
    0,
    8,
    9,
    2,
    "s3,o4,c4,v3,o4,v4,c4",
    "s2R22|s3U63|s2L44|o2D08|o2U66|o2R56|o2D38|c2L31s|c2R58|o2D75|v2R55p|o2D18t|o2D36|v2R50t|v2R16p|c2L00|o2R57s|v2R15",
    "20D:c2,c2,v2,v2|73L:c2,v2,c2,c2"
  ],
  [
    42,
    "立交桥猫阵",
    "长短猫纵横交错，看清两层阻挡链",
    1,
    8,
    9,
    2,
    "s4,k4,c3,o4,v4,k4,v4",
    "s3D17|s3D65|s2U30|s2L10|k2L60p|k2U05t|k2D43|k2U52t|c2U32s|v2D12|v2L26|k2D62|o3U21p|v2U55p|k2L25|o2U71s|v2D76t|v2R38",
    "07R:c2,o2,o2,v2,k2|74L:k2,v2,c2,v2"
  ],
  [
    43,
    "深眠封印带",
    "先醒睡猫再封首箱，撕开全场封印",
    1,
    8,
    9,
    2,
    "s4,c3,v4,k4,o4,c4,o4",
    "s2R26|s3L07|s2L47|s2L20|c2L31|c2L60t|c2U44p|v2D65t|v2D62|o3U71p|o2L24|o2U74|c2U22t|c2D33|c2U77s|o2U51t|o3U53s|k2U02s",
    "06R:v2,v2,k2,k2,o2|18U:o2,k2,c2,o2"
  ],
  [
    44,
    "连封解压快线",
    "流畅连消爽关，一气呵成清空纸箱",
    0,
    8,
    9,
    2,
    "k4,o4,v3,s4,v3,o4,k4",
    "k3U52|k2L36|k2U27|k2R65|o3U10|o2L62|o2L66|o2U00t|v2D31|o2U04s|o2L60t|k2R77|s2U14p|k2L61p|o2U07|v2U57|k2L64|s2U17",
    "73L:v2,v2,s2,k2|48U:v2,s2,o2,v2"
  ],
  [
    45,
    "枢纽双盲高压",
    "卡点试炼！盲盒带叠加四纸袋与双深洞",
    2,
    8,
    9,
    2,
    "s4,k4,o4,v4,c4,k4,s4",
    "s3R34|s2L41|s2L38|s3L22s|k2L62p|k2D37p|k2L53|k2D46t|o2L68p|v3D67p|v2U15s|k2U25|k2U56t|s2R27|o2L30|s2D76s|c2R70|k2D07t",
    "04R:o2,o2,s2,c2,c2|71L:s2,v2,v2,k2,c2"
  ],
  [
    46,
    "双洞齐发奇观",
    "双洞源源不断补猫，把握腾格时机",
    1,
    8,
    9,
    2,
    "o4,s4,c4,v3,k4,s4,o4",
    "o3D13|o2L52p|o2D36|o2U63s|s2U65|s3R67s|s3U44|s2D34t|c2U53t|k2U23|v2U26|o2U55t|s2D07|v2R78|k2D05|s2L00|o2R58p|s2D76p",
    "01R:c2,c2,c2,v2,o2|72L:s2,k2,o2,k2"
  ],
  [
    47,
    "错位封箱博弈",
    "巧用 2 个空垫周转，切忌盲点废色",
    1,
    8,
    9,
    2,
    "v4,k4,o4,s4,c3,k4,s4",
    "v2U62|v3R32p|v3R68|v2L17|k2D76t|k2U70|k2U15|k2U25p|o3U44t|k2L56|k2L57p|c2D55s|c2U50t|s2R38|s2D35s|s2L64s|o2U30|s2L08",
    "73L:o2,o2,k2,s2,s2|02R:c2,s2,s2,k2"
  ],
  [
    48,
    "纸袋迷雾回廊",
    "纸袋深藏关键猫，先开视野再加速",
    1,
    8,
    9,
    2,
    "o4,s4,c4,v4,k4,s4,v4",
    "o3U20|o3L44|o2U60|o2U00|s2R53s|s3R51s|s2U27|s2R56|c2D16t|k3L37p|v2L68p|v2U35p|s2L45t|s2L67p|s2U10|v2R13|v2L65|v2L40t",
    "02R:c2,c2,c2,k2,k2|74L:s2,v2,v2,v2,k2"
  ],
  [
    49,
    "金牌封箱热身",
    "决战前的丝滑连击，攒满自信",
    0,
    8,
    9,
    2,
    "k4,o3,c4,v4,c4,o4,k4",
    "k3U60|k3L37|k3D56t|k2L63|o2L16|o2D25|o3R50p|c2L36p|c2L64s|o2L12|o2L66|c3L00|c2R75|o2L42|k2R15|c2L08t|v2L38|k2L68s",
    "71L:c2,c2,v2,v2,k2|77L:k2,o2,v2,c2"
  ],
  [
    50,
    "旗舰总仓大满贯",
    "第 50 关里程碑卡点，稳住心态破局",
    2,
    8,
    9,
    2,
    "k4,s4,c4,v4,o4,k4,v4,o2",
    "k3R42|k2U60|k2U67|k2L18|s2L07|s2R50p|s2D15p|s2D57t|c2D78t|c2U47t|k2D04s|o2U23|v2R12s|v2U25p|o2D55p|o2D76|v2D74s|v2L00t",
    "30D:c2,c2,v2,v2,k2,o2|71L:o2,k2,k2,v2,o2,v2"
  ],
  [
    51,
    "传奇总舵开闸",
    "二十八只猫猫齐上阵，先理清外圈通道",
    0,
    8,
    9,
    2,
    "k4,c4,s4,v4,k4,v4,k4",
    "k3D16|k3R51|k2D37|k2R60|c3U56t|c3U32p|c2U01|c2U11s|s2D78|k2U20|v2U22|v2L62p|k2U27t|v2L66|v2L63|v2D68|v2L64s|k2D08t",
    "05R:s2,s2,s2,v2,v2|40D:k2,k2,k2,k2,k2"
  ],
  [
    52,
    "五色交响流水线",
    "五品种大箱轮转，盲盒带步步惊心",
    1,
    8,
    9,
    2,
    "s4,o4,c4,k4,c4,s4,o4",
    "s3L12|s2R33|s3L31|s2L24|o2U36|o2L61|o2D48s|o2D77t|c2U27t|s2D46|k2R60|c2L58p|o2L55s|k2L62p|c2R67t|s2L56|c2D75|o3R64",
    "10D:c2,c2,c2,k2,c2|03R:s2,o2,o2,s2,k2"
  ],
  [
    53,
    "胶带铁壁猫城",
    "四只封印猫把守中心，首箱必保零失误",
    1,
    8,
    9,
    2,
    "o4,v4,c4,s4,c4,s4,o4",
    "o3L34|o2L26|o2L66p|o3R77t|v2R73|v2R68|v2U40t|v2D03|c2D53p|s2L32t|o2D48|s2L51s|s2R43t|c2U37|s2L62s|o2R70|s2R75|s2U17",
    "74L:c2,c2,c2,s2,c2|28U:o2,c2,c2,o2,s2"
  ],
  [
    54,
    "丝滑连消狂欢",
    "大师章里的解压爽局，听满耳封箱声",
    0,
    8,
    9,
    2,
    "o4,v4,c3,s4,c4,v4,o4,s2",
    "o3L02|o3L43|o2U25|o2D48|v2D65s|v2R52|v2U30|v3U54p|c2L35|c2U37|o2D61t|v2D78|v2D28t|o2D75|o2D41s|v2U07|s2U57p|v2U70",
    "10D:c2,s2,s2,s2,s2,c2|73L:c2,c2,c2,s2,o2"
  ],
  [
    55,
    "五五残局地狱门",
    "硬核卡点！考验极致猫垫周转艺术",
    2,
    8,
    9,
    2,
    "o4,k4,s4,v4,k4,s4,v4,k2",
    "o3L07|o3D54|o2D38s|o2D36|k2D06t|k2U40|k2L01|k2L67|s3D32s|s2U70|k2D63s|k2L50p|s2U02|k2L51t|s2U12p|s2U15t|v2U42|v2D46|s2D76p",
    "28U:s2,s2,v2,v2,k2,v2|74L:v2,v2,k2,k2,v2"
  ],
  [
    56,
    "猫洞潮汐矩阵",
    "十三只暗管猫源源不断，切忌堵死洞口",
    1,
    8,
    9,
    2,
    "o4,c4,k4,s4,v4,o4,c4,o3",
    "o3L34|o2D28|o2D33p|o2D23t|c2R12|c2L48t|c2R53t|c2R71s|k2R21|k2L68s|o2R55|s3R70|v2R30|c2R10|o2R13p|v2L06|o2L56p|v2R15s",
    "74L:k2,k2,s2,s2,o2,c2,o2|07R:s2,v2,c2,c2,o2,o2"
  ],
  [
    57,
    "全盲夜袭分拣",
    "四只纸袋藏匿核心花色，先探路再爆发",
    1,
    8,
    9,
    2,
    "o4,k4,s4,c4,k4,c4,s4,k2",
    "o3R66|o3U53|o2R24|o2U01|k2D63t|k2U06|k2L12|k2D38|s2L17p|s3L10|c2L18|k2D32t|s2R70s|k2U57|c2L11|k2L61s|c2R23p|s2R26p|c2D78t",
    "48U:s2,s2,c2,c2,c2,k2|75L:k2,k2,c2,s2,s2"
  ],
  [
    58,
    "总舵大师试炼",
    "八大箱精密接力，每一步都算数",
    1,
    8,
    9,
    2,
    "s4,c4,k4,o4,v4,s4,v4,s4",
    "s3U52|s2R26|s3D08|s2R65|c2D04|c2D24t|c2U43t|c2D01|k2R77|k2R70s|k2L61s|o2U57t|v2R47p|v2D64p|s2R30t|s2R45s|s2D74p|v2U33p",
    "72L:k2,o2,o2,o2,v2,v2,v2|18U:s2,s2,s2,s2,v2,s2,v2"
  ],
  [
    59,
    "终章前夜冲锋",
    "全机制高能预演，只差临门一脚登顶",
    2,
    8,
    9,
    2,
    "v4,o4,c4,s4,o4,c4,v4,o2",
    "v3D53|v2L12|v2R46t|v2L32|o2L62|o2R74|o2R47t|o2D08|c2D45|c2D35|v2D31s|o3U26p|c2D41|o2R71t|v2D06p|o2L65s|v2L68|o2U00s|o2R70",
    "73L:c2,c2,s2,s2,c2,s2|10D:s2,c2,o2,v2,c2"
  ],
  [
    60,
    "猫快递传奇总舵",
    "第 60 关终极盛典，通关即加冕传奇总舵主",
    2,
    8,
    9,
    2,
    "k4,v4,c4,o4,c4,k4,o4,k2",
    "k3U56|k3U21|k2U24|k2L08|v2L07t|v3L28|v2R77t|v2R47s|c2D05p|c2R78s|o2D62p|o2L30|k2D32s|c2R12|o2R11|o2D45|k2L60|k2U74t",
    "76L:c2,c2,o2,k2,c2,c2|03R:k2,o2,o2,c2,k2,o2"
  ]
];

/**
 * 《猫猫钻纸箱》60 关商业波浪主线题库（6 章节 × 10 关）：
 * 全部经由逆向 DAG 防死锁构造 + A* 精确求解器 (100% 可解、最优峰值占垫 <= 4) + 聪明人类前瞻 Bot 160 局校准生成。
 */
export const MAIN_LEVELS: readonly LevelDefinition[] = COMPACT_MAIN_LEVELS.map(decodeLevel);

export function getMainLevel(levelNumber: number): LevelDefinition {
  const clamped = Math.max(1, Math.min(MAIN_LEVELS.length, Math.floor(levelNumber)));
  return MAIN_LEVELS[clamped - 1]!;
}

export function getLevelChapter(levelNumber: number): LevelChapterMeta {
  const clamped = Math.max(1, Math.min(MAIN_LEVELS.length, Math.floor(levelNumber)));
  for (let i = 0; i < LEVEL_CHAPTERS.length; i++) {
    const ch = LEVEL_CHAPTERS[i]!;
    if (clamped >= ch.startLevel && clamped <= ch.endLevel) {
      return ch;
    }
  }
  return LEVEL_CHAPTERS[0]!;
}

export function formatLocalDateSeed(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function cloneLevelDefinition(level: LevelDefinition): LevelDefinition {
  return {
    ...level,
    cats: level.cats.map((c) => ({ ...c, head: { ...c.head } })),
    tunnels: level.tunnels.map((t) => ({
      ...t,
      pos: { ...t.pos },
      queue: t.queue.map((q) => ({ ...q })),
    })),
    boxes: level.boxes.map((b) => ({ ...b })),
  };
}

export function getDailyLevel(dateSeed: string = formatLocalDateSeed()): LevelDefinition {
  const exact = VERIFIED_DAILY_POOL.find((entry) => entry.seed === dateSeed);
  const picked =
    exact ?? VERIFIED_DAILY_POOL[hashSeed(`daily-pool-v2:${dateSeed}`) % VERIFIED_DAILY_POOL.length]!;
  const cloned = cloneLevelDefinition(picked.level);
  cloned.id = `daily-${dateSeed}`;
  cloned.title = `每日残局 · ${dateSeed}`;
  return cloned;
}
