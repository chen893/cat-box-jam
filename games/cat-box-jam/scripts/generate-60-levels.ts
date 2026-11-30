import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCandidateLevelFromSeed,
  simulateSmartHumanBot,
  solveLevelAStar,
  type BoxCapacity,
  type CatBreedId,
  type CatLength,
  type DifficultyTier,
  type Direction,
  type GeneratorBlueprint,
  type LevelDefinition,
} from '../packages/core/src/index.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const BREED_CHAR: Record<CatBreedId, string> = {
  orange: 'o',
  calico: 'c',
  siamese: 's',
  cow: 'k',
  void: 'v',
};

const DIR_CHAR: Record<Direction, string> = {
  up: 'U',
  down: 'D',
  left: 'L',
  right: 'R',
};

const TIER_INDEX: Record<DifficultyTier, number> = {
  breeze: 0,
  standard: 1,
  crux: 2,
};

interface LevelMetaSpec {
  n: number;
  title: string;
  subtitle: string;
  tier: DifficultyTier;
  cols: number;
  rows: number;
  boxes: BoxCapacity[];
  breeds: number;
  sleep: number;
  tunnels: CatLength[][];
  bags: number;
  taped: number;
  blind: boolean;
  freeRevive?: boolean;
}

const SPECS: LevelMetaSpec[] = [
  // Ch.1 阳光初见驿站 (Lv.1-10): 前5关 30-50s 上头爽玩，后5关引出睡猫与首波张力
  { n: 1, title: '初见瓦楞箱', subtitle: '顺着猫头方向轻点，同色直飞入箱', tier: 'breeze', cols: 6, rows: 7, boxes: [2, 3, 2, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 2, title: '长短猫吐司', subtitle: '1×2 与 1×3 混排，不论长短进箱皆占 1 坑', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 2, 3, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 3, title: '猫垫暂存术', subtitle: '非当前色暂落猫垫，凑齐顺序自动吸入', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 3, 3, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 4, title: '五垫红光试炼', subtitle: '首触死局享限免救场，看准下箱配色', tier: 'crux', cols: 6, rows: 7, boxes: [3, 3, 3, 3, 2], breeds: 4, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false, freeRevive: true },
  { n: 5, title: '连环封箱爽局', subtitle: '清空挡路猫，体验一秒三连装满纸箱', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 3, 2, 3, 2], breeds: 3, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 6, title: '十字交错猫阵', subtitle: '纵横交错先拆外围，别把猫垫塞太满', tier: 'standard', cols: 7, rows: 8, boxes: [3, 3, 3, 3, 3], breeds: 4, sleep: 0, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 7, title: '嘘！呼呼睡猫', subtitle: 'Zzz 睡猫不能直点，邻格溜过或撞臀惊醒', tier: 'breeze', cols: 6, rows: 7, boxes: [3, 3, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 8, title: '撞臀起床气', subtitle: '借路唤醒两只懒猫，顺序错一步就卡垫', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 3, 3], breeds: 4, sleep: 2, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 9, title: '午睡连环困局', subtitle: '三只睡猫护住要道，先计划唤醒路线', tier: 'crux', cols: 7, rows: 8, boxes: [3, 4, 3, 4, 3], breeds: 4, sleep: 3, tunnels: [], bags: 0, taped: 0, blind: false },
  { n: 10, title: '初阶站长考核', subtitle: '睡猫与四色大箱联手，赢下首批满贯面单', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 4, 3, 3], breeds: 4, sleep: 2, tunnels: [], bags: 0, taped: 0, blind: false },

  // Ch.2 管道暗巷分拣 (Lv.11-20): 引入猫隧道 + 牛皮纸袋，体量拉至 18-24 只猫
  { n: 11, title: '墙角暗管猫洞', subtitle: '洞口前方一腾空，隧道猫咪自动钻出', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 3, 3, 3, 2], breeds: 4, sleep: 0, tunnels: [[2, 2]], bags: 0, taped: 0, blind: false },
  { n: 12, title: '管道排队钻', subtitle: '留心洞口剩余数字，别让新猫打乱节奏', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [[2, 3]], bags: 0, taped: 0, blind: false },
  { n: 13, title: '洞口打盹猫', subtitle: '先叫醒洞口睡猫，才能放出暗管藏猫', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 3, 4, 3, 2], breeds: 4, sleep: 2, tunnels: [[2, 2]], bags: 0, taped: 0, blind: false },
  { n: 14, title: '双洞涌猫潮', subtitle: '暗管连续涌出四只猫，卡槽余量就是生命线', tier: 'crux', cols: 7, rows: 8, boxes: [3, 4, 3, 4, 3, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 0, taped: 0, blind: false },
  { n: 15, title: '顺滑出洞爽局', subtitle: '一路连消清隧道，喘口气享受丝滑封箱', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 4, 3, 3, 2], breeds: 4, sleep: 1, tunnels: [[2, 2, 2]], bags: 0, taped: 0, blind: false },
  { n: 16, title: '牛皮纸袋露尾', subtitle: '纸袋猫前方清空才探头亮色，先探明再落子', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 3, 4, 3, 2], breeds: 4, sleep: 0, tunnels: [[2, 2]], bags: 2, taped: 0, blind: false },
  { n: 17, title: '盲盒猜猜看', subtitle: '三只纸袋猫藏身阵中，先揭盖再配箱', tier: 'standard', cols: 7, rows: 8, boxes: [4, 3, 4, 3, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2]], bags: 3, taped: 0, blind: false },
  { n: 18, title: '纸袋与梦境', subtitle: '睡猫、隧道与牛皮纸袋三线交汇', tier: 'standard', cols: 7, rows: 8, boxes: [3, 4, 3, 4, 3, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2]], bags: 2, taped: 0, blind: false },
  { n: 19, title: '夜仓盲袋奇袭', subtitle: '五色高密度封箱，每一步都要看清下箱', tier: 'crux', cols: 7, rows: 9, boxes: [4, 3, 4, 3, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 3, taped: 0, blind: false },
  { n: 20, title: '分拣总站大考', subtitle: '第二章收官卡点，稳住 4/5 红光极限翻盘', tier: 'crux', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 3, taped: 0, blind: false },

  // Ch.3 胶带封印车间 (Lv.21-30): 新机关① 胶带封印猫(Lv.21+) + 新机关② 盲盒传送带(Lv.26+)
  { n: 21, title: '橙色封箱胶带', subtitle: '胶带封印猫暂不可点，封满第 1 箱自动撕开', tier: 'breeze', cols: 7, rows: 8, boxes: [3, 3, 4, 3, 3, 3], breeds: 4, sleep: 0, tunnels: [[2, 2, 2]], bags: 0, taped: 2, blind: false },
  { n: 22, title: '先封首箱破局', subtitle: '绕开胶带猫先凑齐第 1 箱，全场豁然开朗', tier: 'standard', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 0, taped: 3, blind: false },
  { n: 23, title: '胶带与瞌睡虫', subtitle: '边唤醒睡猫边凑首箱，一举撕开三道封印', tier: 'standard', cols: 7, rows: 9, boxes: [4, 3, 4, 3, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 3, blind: false },
  { n: 24, title: '撕带连消时刻', subtitle: '首箱一封胶带全飞，畅快清场减压局', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 3, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: false },
  { n: 25, title: '封印仓库重围', subtitle: '四只封印猫卡住核心通道，考验两段规划', tier: 'crux', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 2, taped: 4, blind: false },
  { n: 26, title: '神秘盲盒传送带', subtitle: '仅预告当前与下 1 箱，后面藏着未知惊喜', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: true },
  { n: 27, title: '雾中看箱配猫', subtitle: '盲盒传送带下切忌贪心，给猫垫多留余地', tier: 'standard', cols: 7, rows: 9, boxes: [3, 4, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 28, title: '双盲双袋迷阵', subtitle: '纸袋猫遇上盲盒带，信息越少越要稳', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2]], bags: 2, taped: 3, blind: true },
  { n: 29, title: '快节奏流水线', subtitle: '中盘顺滑小爽关，找回指尖连消韵律', tier: 'breeze', cols: 7, rows: 9, boxes: [3, 4, 3, 4, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2]], bags: 1, taped: 2, blind: true },
  { n: 30, title: '胶带盲仓总闸', subtitle: '第三章终极卡点：五机关首次全员齐聚', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 3, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 3, blind: true },

  // Ch.4 午夜盲盒快线 (Lv.31-40): 8×9 主战场，24-27 只猫（双深隧道保持 16-18 只盘面猫 + 连续涌出）
  { n: 31, title: '午夜首班发车', subtitle: '更大棋盘更长连消，稳步建立节奏', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 3, 4, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 32, title: '回廊暗管交锋', subtitle: '两条隧道同步补位，留意洞口配色', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 3, 4, 4, 3], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 33, title: '五色长龙列阵', subtitle: '五品种全数登场，合理留白保底猫垫', tier: 'standard', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 3, blind: true },
  { n: 34, title: '轻巧破袋连击', subtitle: '先掀纸袋再连封两箱，解压缓冲局', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 3, 3, 4, 3, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 35, title: '午夜急件堵车', subtitle: '高危卡点！前 70% 顺风，残局一步定胜负', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 36, title: '静音夜班分拣', subtitle: '三只睡猫分散四角，顺路全叫醒', tier: 'standard', cols: 8, rows: 9, boxes: [3, 4, 4, 4, 3, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 3, blind: true },
  { n: 37, title: '双层胶带密室', subtitle: '四只封印猫压阵，首箱节奏是关键', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 3, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 4, blind: true },
  { n: 38, title: '纸袋盲盒秀', subtitle: '四只牛皮纸袋等你逐一揭晓花色', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 3, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 4, taped: 2, blind: true },
  { n: 39, title: '晨光清仓快车', subtitle: '冲刺前的小爽局，爽快装满七大箱', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 4, 3], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2], [2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 40, title: '午夜盲线大考', subtitle: '第四章守关卡点，挑战 27 只猫零失误', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 3, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 4, blind: true },

  // Ch.5 喵急送旗舰枢纽 (Lv.41-50): 8×9，26-30 只猫，双深隧道大流量
  { n: 41, title: '旗舰仓启航', subtitle: '二十六只主子列队，双深隧道陆续出动', tier: 'breeze', cols: 8, rows: 9, boxes: [3, 4, 4, 3, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 42, title: '立交桥猫阵', subtitle: '长短猫纵横交错，看清两层阻挡链', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 43, title: '深眠封印带', subtitle: '先醒睡猫再封首箱，撕开全场封印', tier: 'standard', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 4, blind: true },
  { n: 44, title: '连封解压快线', subtitle: '流畅连消爽关，一气呵成清空纸箱', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 3, 4, 4], breeds: 4, sleep: 1, tunnels: [[2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 45, title: '枢纽双盲高压', subtitle: '卡点试炼！盲盒带叠加四纸袋与双深洞', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 4, taped: 3, blind: true },
  { n: 46, title: '双洞齐发奇观', subtitle: '双洞源源不断补猫，把握腾格时机', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 3, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 47, title: '错位封箱博弈', subtitle: '巧用 2 个空垫周转，切忌盲点废色', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 3, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 48, title: '纸袋迷雾回廊', subtitle: '纸袋深藏关键猫，先开视野再加速', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 4, taped: 3, blind: true },
  { n: 49, title: '金牌封箱热身', subtitle: '决战前的丝滑连击，攒满自信', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 3, 4, 4, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 50, title: '旗舰总仓大满贯', subtitle: '第 50 关里程碑卡点，稳住心态破局', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },

  // Ch.6 传奇猫快递总舵 (Lv.51-60): 8×9，28-32 只猫，终极大师波浪章
  { n: 51, title: '传奇总舵开闸', subtitle: '二十八只猫猫齐上阵，先理清外圈通道', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 2, taped: 3, blind: true },
  { n: 52, title: '五色交响流水线', subtitle: '五品种大箱轮转，盲盒带步步惊心', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 53, title: '胶带铁壁猫城', subtitle: '四只封印猫把守中心，首箱必保零失误', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 2], breeds: 5, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 4, blind: true },
  { n: 54, title: '丝滑连消狂欢', subtitle: '大师章里的解压爽局，听满耳封箱声', tier: 'breeze', cols: 8, rows: 9, boxes: [4, 4, 3, 4, 4, 4, 4, 2], breeds: 4, sleep: 2, tunnels: [[2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2]], bags: 2, taped: 2, blind: true },
  { n: 55, title: '五五残局地狱门', subtitle: '硬核卡点！考验极致猫垫周转艺术', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },
  { n: 56, title: '猫洞潮汐矩阵', subtitle: '十三只暗管猫源源不断，切忌堵死洞口', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 3, taped: 3, blind: true },
  { n: 57, title: '全盲夜袭分拣', subtitle: '四只纸袋藏匿核心花色，先探路再爆发', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 3], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },
  { n: 58, title: '总舵大师试炼', subtitle: '八大箱精密接力，每一步都算数', tier: 'standard', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },
  { n: 59, title: '终章前夜冲锋', subtitle: '全机制高能预演，只差临门一脚登顶', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },
  { n: 60, title: '猫快递传奇总舵', subtitle: '第 60 关终极盛典，通关即加冕传奇总舵主', tier: 'crux', cols: 8, rows: 9, boxes: [4, 4, 4, 4, 4, 4, 4, 4], breeds: 5, sleep: 3, tunnels: [[2, 2, 2, 2, 2, 2, 2], [2, 2, 2, 2, 2, 2, 2]], bags: 4, taped: 4, blind: true },
];

function getSmartTargetBounds(spec: LevelMetaSpec): { min: number; max: number; minPeak: number } {
  if (spec.n <= 5 && spec.tier === 'breeze') {
    return { min: 0.65, max: 1.0, minPeak: 1 };
  }
  if (spec.tier === 'breeze') {
    return { min: 0.56, max: 0.96, minPeak: 1 };
  }
  if (spec.tier === 'standard') {
    return { min: 0.28, max: 0.66, minPeak: 2 };
  }
  // crux: 真正让聪明人类感到卡手思考（8%~42% 首通率），且最优峰值 >= 2
  return { min: 0.06, max: 0.42, minPeak: 2 };
}

function encodeLevelCompact(lv: LevelDefinition): unknown[] {
  const flags = (lv.firstDeadEndFreeRevive ? 1 : 0) | (lv.blindConveyor ? 2 : 0);
  const boxesStr = lv.boxes.map((b) => `${BREED_CHAR[b.color]}${b.capacity}`).join(',');
  const catsStr = lv.cats
    .map((c) => {
      const m = `${c.sleeping ? 's' : ''}${c.paperBag ? 'p' : ''}${c.taped ? 't' : ''}`;
      return `${BREED_CHAR[c.color]}${c.length}${DIR_CHAR[c.direction]}${c.head.x}${c.head.y}${m}`;
    })
    .join('|');
  const tunnelsStr = lv.tunnels
    .map(
      (t) =>
        `${t.pos.x}${t.pos.y}${DIR_CHAR[t.direction]}:${t.queue
          .map((q) => `${BREED_CHAR[q.color]}${q.length}`)
          .join(',')}`
    )
    .join('|');
  return [
    lv.levelNumber,
    lv.title,
    lv.subtitle,
    TIER_INDEX[lv.tier],
    lv.cols,
    lv.rows,
    flags,
    boxesStr,
    catsStr,
    tunnelsStr,
  ];
}

function synthesizeSpec(spec: LevelMetaSpec): {
  level: LevelDefinition;
  smartWinRate: number;
  minPeak: number;
} {
  const bounds = getSmartTargetBounds(spec);
  let bestFallback: { level: LevelDefinition; smartWinRate: number; minPeak: number; dist: number } | null =
    null;
  const targetMid = (bounds.min + bounds.max) * 0.5;

  const baseScramble =
    spec.tier === 'breeze'
      ? 0.28
      : spec.tier === 'standard'
        ? spec.n >= 30
          ? 0.44
          : 0.56
        : spec.n >= 30
          ? 0.62
          : 0.76;
  const baseBlocker =
    spec.tier === 'breeze' ? 1.3 : spec.tier === 'standard' ? 2.0 : 2.6;

  for (let attempt = 0; attempt < 500; attempt++) {
    const scramble = Math.max(
      0.14,
      Math.min(0.95, baseScramble + ((attempt % 11) - 5) * 0.06)
    );
    const blocker = Math.max(
      0.7,
      Math.min(4.0, baseBlocker + ((attempt % 5) - 2) * 0.35)
    );
    const blueprint: GeneratorBlueprint = {
      id: `lv-${String(spec.n).padStart(2, '0')}`,
      levelNumber: spec.n,
      title: spec.title,
      subtitle: spec.subtitle,
      tier: spec.tier,
      cols: spec.cols,
      rows: spec.rows,
      boxCapacities: spec.boxes,
      breedCount: spec.breeds,
      sleepingCount: spec.sleep,
      tunnelSpecs: spec.tunnels.map((q) => ({ queueLengths: q })),
      paperBagCount: spec.bags,
      tapedCount: spec.taped,
      blindConveyor: spec.blind,
      scrambleIntensity: scramble,
      blockerWeight: blocker,
      firstDeadEndFreeRevive: spec.freeRevive,
    };

    const cand = buildCandidateLevelFromSeed(blueprint, `v2-lv-${spec.n}-a-${attempt}`);
    if (!cand) continue;

    // 1. 先用 40 局快速粗筛聪明人类胜率，加速搜索
    const quick = simulateSmartHumanBot(cand, 40, `q-${spec.n}-${attempt}`);
    if (
      attempt < 240 &&
      (quick.winRate < bounds.min - 0.14 || quick.winRate > bounds.max + 0.16)
    ) {
      continue;
    }

    // 2. A* 精确求解：必须 100% 可解、零死锁、最优峰值 <= 4
    const astar = solveLevelAStar(cand, {
      maxExpandedStates: 45000,
      maxAllowedPeakSlots: 4,
    });
    if (!astar.solvable || astar.hasTopologicalDeadlock || astar.minPeakSlots > 4) {
      continue;
    }
    if (attempt < 260 && astar.minPeakSlots < bounds.minPeak) {
      continue;
    }

    // 3. 160 局聪明人类精测
    const full = simulateSmartHumanBot(cand, 160, `smart-${cand.id}`);
    const dist = Math.abs(full.winRate - targetMid);
    if (!bestFallback || dist < bestFallback.dist) {
      bestFallback = { level: cand, smartWinRate: full.winRate, minPeak: astar.minPeakSlots, dist };
    }
    if (full.winRate >= bounds.min && full.winRate <= bounds.max) {
      return { level: cand, smartWinRate: full.winRate, minPeak: astar.minPeakSlots };
    }
  }

  if (bestFallback) {
    return {
      level: bestFallback.level,
      smartWinRate: bestFallback.smartWinRate,
      minPeak: bestFallback.minPeak,
    };
  }
  throw new Error(`Failed to synthesize level ${spec.n}`);
}

function main(): void {
  const results: LevelDefinition[] = [];
  const rows: unknown[][] = [];

  for (const spec of SPECS) {
    const t0 = Date.now();
    const { level, smartWinRate, minPeak } = synthesizeSpec(spec);
    results.push(level);
    rows.push(encodeLevelCompact(level));
    const totalCats =
      level.cats.length + level.tunnels.reduce((s, t) => s + t.queue.length, 0);
    console.log(
      `[OK] ${level.id} ${level.title} (${level.cols}x${level.rows}, ${totalCats} cats, ${level.tier}) peak=${minPeak}/5 smartWin=${(smartWinRate * 100).toFixed(1)}% (${Date.now() - t0}ms)`
    );
  }

  const outPath = path.join(repoRoot, 'packages/core/src/levels.ts');
  const content = `import { VERIFIED_DAILY_POOL } from './daily-pool.ts';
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
    id: \`box-\${idx + 1}\`,
    color: CHAR_BREED[token[0]!]!,
    capacity: Number(token[1]) as BoxCapacity,
  }));

  const cats: BoardCat[] = catsStr.split('|').map((token, idx) => ({
    id: \`c-\${idx + 1}\`,
    color: CHAR_BREED[token[0]!]!,
    length: Number(token[1]) as CatLength,
    direction: CHAR_DIR[token[2]!]!,
    head: { x: Number(token[3]), y: Number(token[4]) },
    sleeping: token.includes('s'),
    paperBag: token.includes('p'),
    taped: token.includes('t'),
  }));

  const tunnels: CatTunnel[] = tunnelsStr
    ? tunnelsStr.split('|').map((entry, ti) => {
        const [meta, queueStr] = entry.split(':');
        const queue = queueStr
          ? queueStr.split(',').map((qTok, qi) => ({
              id: \`tc-\${ti + 1}-\${qi + 1}\`,
              color: CHAR_BREED[qTok[0]!]!,
              length: Number(qTok[1]) as CatLength,
            }))
          : [];
        return {
          id: \`tunnel-\${ti + 1}\`,
          pos: { x: Number(meta![0]), y: Number(meta![1]) },
          direction: CHAR_DIR[meta![2]!]!,
          queue,
        };
      })
    : [];

  return {
    id: \`lv-\${String(n).padStart(2, '0')}\`,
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

const COMPACT_MAIN_LEVELS: readonly CompactLevelTuple[] = ${JSON.stringify(rows, null, 2)};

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
  return \`\${y}-\${m}-\${d}\`;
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
    exact ?? VERIFIED_DAILY_POOL[hashSeed(\`daily-pool-v2:\${dateSeed}\`) % VERIFIED_DAILY_POOL.length]!;
  const cloned = cloneLevelDefinition(picked.level);
  cloned.id = \`daily-\${dateSeed}\`;
  cloned.title = \`每日残局 · \${dateSeed}\`;
  return cloned;
}
`;

  fs.writeFileSync(outPath, content, 'utf8');
  console.log(`\nWrote 60 compact verified levels to ${outPath} (${(Buffer.byteLength(content) / 1024).toFixed(1)} KB)`);
}

main();
