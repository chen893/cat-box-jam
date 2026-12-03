import {
  BREED_META,
  CONTAINER_SKINS,
  getLoungeCatSpec,
  type CatBreedId,
  type ContainerSkinId,
  type LevelDefinition,
  type LoungeCatId,
  type MatchConfession,
} from '@cat-box-jam/core';
import { drawOrientedTrueCat, drawVestIcon, roundRectPath } from './cat-art.ts';
import { drawLoungeCatAvatar } from './cat-lounge-renderer.ts';

export const RECEIPT_WIDTH = 720;
export const RECEIPT_HEIGHT = 960;

export interface ReceiptPosterInput {
  level: LevelDefinition;
  revivesUsed: number;
  containerSkin: ContainerSkinId;
  completedDateText: string;
  blockedCount?: number;
  clutchEscape?: boolean;
  isDaily?: boolean;
  footerBrandText?: string;
  confession?: MatchConfession | null;
  featuredCatId?: LoungeCatId;
  /** 结算面单右侧猫猫印章主子（独立于 featuredCatId，换用后即时重绘面单） */
  stampCatId?: LoungeCatId;
  /** 该印章主子是否已喂满爱心（满心叠加金边亲签勋章环） */
  stampMaxedHeart?: boolean;
  featuredCatImage?: CanvasImageSource | null;
  /** 预留微信小程序太阳码贴图位（仅在非 xhs 平台且传入有效图像时绘制） */
  miniProgramCodeImage?: CanvasImageSource | null;
  platform?: 'web' | 'xhs' | 'wechat-game';
  blameNoteCleared?: boolean;
  allMainCleared?: boolean;
  winStreak?: number;
  helpsUsed?: number;
  deadlockRewindUsed?: boolean;
}

function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function resolveStampBadge(input: ReceiptPosterInput): {
  title: string;
  subtitle: string;
} {
  if (input.isDaily || input.level.levelNumber === 0) {
    return { title: '今日已签收', subtitle: '今日残局' };
  }
  const helps = Math.max(0, input.helpsUsed ?? 0);
  const hadDeadlockRescue = Boolean(input.deadlockRewindUsed) || input.revivesUsed > 0;
  if (!hadDeadlockRescue && helps === 0) {
    return {
      title: '一气呵成',
      subtitle:
        input.level.levelNumber === 60 && input.allMainCleared !== false
          ? '全关大满贯'
          : input.clutchEscape
            ? '惊险零助通'
            : '顺滑封箱',
    };
  }
  if (!hadDeadlockRescue && helps <= 2) {
    return { title: '稳扎稳打', subtitle: '巧用辅助' };
  }
  return {
    title: '顺利封箱',
    subtitle: input.revivesUsed > 0 ? '扩台过关' : '全部装箱',
  };
}

function resolvePackingStatusText(input: ReceiptPosterInput): string {
  if (input.revivesUsed > 0) {
    return `救场 ${input.revivesUsed} 次`;
  }
  const helps = Math.max(0, input.helpsUsed ?? 0);
  if (input.deadlockRewindUsed || helps >= 3) {
    return '顺利封箱';
  }
  if (helps >= 1) {
    return '稳扎稳打';
  }
  if (input.clutchEscape) {
    return '极限过关';
  }
  return '一命通关';
}

function getImgDims(
  img: CanvasImageSource | null | undefined
): { w: number; h: number } | null {
  if (!img || typeof img !== 'object') return null;
  const a = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number; complete?: boolean };
  if (a.complete === false) return null;
  const w = Number(a.naturalWidth || a.width || 0);
  const h = Number(a.naturalHeight || a.height || 0);
  return w > 0 && h > 0 ? { w, h } : null;
}

export function resolveContainerBreedRemark(
  skin: ContainerSkinId,
  dominantBreed: CatBreedId,
  seedNum = 0
): string {
  const breedName = BREED_META[dominantBreed].name;
  const pick = (list: readonly string[]): string =>
    list[Math.abs(seedNum) % list.length]!;

  switch (skin) {
    case 'air_fryer':
      return pick([
        `${breedName}刚钻进炸锅胆，圆乎乎一团`,
        `内含暖烘烘${breedName}，请备小鱼干`,
      ]);
    case 'open_laptop':
      return pick([
        `${breedName}趴在键盘上不想挪窝`,
        `别合盖，${breedName}正占着暖风口`,
      ]);
    case 'supermarket_bag':
      return pick([
        `${breedName}钻进塑料袋就不肯出来了`,
        `拎起就打呼噜，建议连袋一起收`,
      ]);
    case 'torn_shoebox':
      return pick([
        `鞋盒小了两号，${breedName}还是挤进去了`,
        `开盖当心${breedName}直接弹出来`,
      ]);
    case 'felt_nest':
      return pick([
        `${breedName}一坐进毛毡窝就秒睡`,
        `暖乎乎猫窝，附带持续呼噜声`,
      ]);
    case 'lucky_pouch':
      return pick([
        `${breedName}稳稳装进招财锦袋`,
        `金绳系好了，今天手气不错`,
      ]);
    case 'standard_carton':
    default:
      return pick([
        `${breedName}自己钻进纸箱躺平了`,
        `箱盖封好，开箱请备小鱼干`,
      ]);
  }
}

function resolveChallengeHookText(input: ReceiptPosterInput): string {
  if (input.isDaily || input.level.levelNumber === 0) {
    return '今日残局已签收，来试试手气';
  }
  if (input.level.levelNumber === 60 && input.allMainCleared !== false) {
    return '全 60 关已装满，来接下一单';
  }
  if (input.clutchEscape && input.revivesUsed === 0) {
    return '极限卡点封箱，来接这单猫局';
  }
  if (input.revivesUsed === 0) {
    return '一命顺滑封箱，来挑战同款猫局';
  }
  return '单手装猫进纸箱，来试试这关';
}

function drawRightTriangle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  color: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size * 0.55);
  ctx.lineTo(x + size * 0.85, y);
  ctx.lineTo(x, y + size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * 纯 Canvas 2D 绘制 3:4 热敏纸风格《猫快递面单》（720×960 逻辑坐标系，零 DOM 依赖，H5 与微信小游戏共用）
 * 四段视觉节奏：
 * 1. 顶部黑底快递发件头
 * 2. 核心战绩主舞台（去重合并 + 猫猫印章与朱砂红通关章共存 + 口供高光或细条形码）
 * 3. 本箱猫咪清单 + 容器俏皮单行备注
 * 4. 撕票式底部「扫码推广回执联」（微信端配 140×140 静区扫码框，小红书端仅保留搜词）
 */
export function drawCatExpressReceipt(
  ctx: CanvasRenderingContext2D,
  input: ReceiptPosterInput
): void {
  const width = RECEIPT_WIDTH;
  const height = RECEIPT_HEIGHT; // 严格 3:4 比例，适配微信/朋友圈/小红书竖图传播

  // 1. 暖木底衬背景
  ctx.fillStyle = '#E5D5BC';
  ctx.fillRect(0, 0, width, height);

  // 2. 热敏纸主体 + 上下精细锯齿撕纸边缘
  const paperX = 44;
  const paperY = 36;
  const paperW = width - 88; // 632
  const paperH = height - 72; // 888
  const tearY = 668;
  const notchR = 13;

  const tracePaperPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(paperX, paperY + 11);
    const teethCount = 34;
    for (let i = 0; i <= teethCount; i++) {
      const tx = paperX + (i / teethCount) * paperW;
      const ty = paperY + (i % 2 === 0 ? 11 : 0);
      ctx.lineTo(tx, ty);
    }
    ctx.lineTo(paperX + paperW, tearY - notchR);
    ctx.arc(paperX + paperW, tearY, notchR, -Math.PI * 0.5, Math.PI * 0.5, true);
    ctx.lineTo(paperX + paperW, paperY + paperH - 11);
    for (let i = teethCount; i >= 0; i--) {
      const tx = paperX + (i / teethCount) * paperW;
      const ty = paperY + paperH - (i % 2 === 0 ? 11 : 0);
      ctx.lineTo(tx, ty);
    }
    ctx.lineTo(paperX, tearY + notchR);
    ctx.arc(paperX, tearY, notchR, Math.PI * 0.5, -Math.PI * 0.5, true);
    ctx.closePath();
  };

  ctx.save();
  ctx.shadowColor = 'rgba(42, 26, 12, 0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  ctx.fillStyle = '#FCF9F2';
  tracePaperPath();
  ctx.fill();
  ctx.restore();

  // 热敏纸微纸纹噪点 + 撕纸压痕 + 底部回执联浅暖衬底
  ctx.save();
  tracePaperPath();
  ctx.clip();

  // 底部推广回执联独立淡奶黄衬底，自然区隔战绩区与扫码转化区
  ctx.fillStyle = '#F7EFE0';
  ctx.fillRect(paperX, tearY, paperW, paperY + paperH - tearY);

  const topTearGrad = ctx.createLinearGradient(0, paperY, 0, paperY + 28);
  topTearGrad.addColorStop(0, 'rgba(130, 102, 70, 0.14)');
  topTearGrad.addColorStop(0.55, 'rgba(130, 102, 70, 0.04)');
  topTearGrad.addColorStop(1, 'rgba(130, 102, 70, 0)');
  ctx.fillStyle = topTearGrad;
  ctx.fillRect(paperX, paperY, paperW, 28);

  const bottomTearGrad = ctx.createLinearGradient(0, paperY + paperH - 22, 0, paperY + paperH);
  bottomTearGrad.addColorStop(0, 'rgba(130, 102, 70, 0)');
  bottomTearGrad.addColorStop(1, 'rgba(130, 102, 70, 0.1)');
  ctx.fillStyle = bottomTearGrad;
  ctx.fillRect(paperX, paperY + paperH - 22, paperW, 22);

  let grainSeed =
    hashSeed(`${input.level.id}-${input.completedDateText}-${input.level.boxes.length}`) || 97;
  for (let i = 0; i < 380; i++) {
    grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0;
    const gx = paperX + ((grainSeed & 0xffff) / 0xffff) * paperW;
    grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0;
    const gy = paperY + 12 + ((grainSeed & 0xffff) / 0xffff) * (paperH - 24);
    const radius = 0.7 + ((grainSeed >>> 20) % 3) * 0.45;
    const alpha = 0.024 + ((grainSeed >>> 24) % 4) * 0.008;
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(148, 118, 86, ${alpha.toFixed(3)})`
        : `rgba(88, 72, 56, ${alpha.toFixed(3)})`;
    ctx.fillRect(gx, gy, radius, radius);
  }

  ctx.strokeStyle = 'rgba(136, 110, 82, 0.07)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 7]);
  ctx.beginPath();
  ctx.moveTo(paperX + 10, paperY + 21);
  ctx.lineTo(paperX + paperW - 10, paperY + 21);
  ctx.stroke();
  ctx.restore();

  // 热敏黑框内线（上联主框 + 下联回执框在 tearY 处以撕票虚线相连）
  const innerX = paperX + 26; // 70
  const innerTop = paperY + 34; // 70
  const innerW = paperW - 52; // 580
  const innerBottom = paperY + paperH - 34; // 890
  ctx.strokeStyle = '#221E1D';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX, innerTop, innerW, innerBottom - innerTop);

  const sansFont = '"PingFang SC", "Microsoft YaHei", sans-serif';

  const drawDashedRule = (ry: number, dash: [number, number] = [8, 6], color = '#221E1D'): void => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(innerX, ry);
    ctx.lineTo(innerX + innerW, ry);
    ctx.stroke();
    ctx.restore();
  };

  // === 段 1：顶部特快猫头栏（70..140） ===
  ctx.fillStyle = '#221E1D';
  ctx.fillRect(innerX, innerTop, innerW, 70);

  ctx.fillStyle = '#FCF9F2';
  ctx.font = `900 30px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('喵急送 · 猫快递面单', innerX + 20, innerTop + 35);

  ctx.fillStyle = '#FFB74D';
  roundRectPath(ctx, innerX + innerW - 154, innerTop + 15, 136, 40, 8);
  ctx.fill();
  ctx.fillStyle = '#221E1D';
  ctx.font = `900 19px ${sansFont}`;
  ctx.textAlign = 'center';
  ctx.fillText(input.isDaily ? '限定残局件' : '特快液态件', innerX + innerW - 86, innerTop + 35);

  // === 段 2：核心战绩主舞台 + 双印章共存（140..398） ===
  const skinSpec =
    CONTAINER_SKINS.find((s) => s.id === input.containerSkin) ?? CONTAINER_SKINS[0]!;
  const totalCats = input.level.cats.length;
  const resolvedStampCatId = input.stampCatId ?? input.featuredCatId;
  const lvBadge =
    input.level.levelNumber > 0 ? `第 ${input.level.levelNumber} 关` : '今日残局';

  // 左上大号关卡名
  const heroLeftX = innerX + 22;
  const titleY = 178;
  ctx.fillStyle = '#221E1D';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `900 38px ${sansFont}`;
  ctx.fillText(lvBadge, heroLeftX, titleY);

  const lvTextW = ctx.measureText(lvBadge).width;
  if (typeof input.winStreak === 'number' && input.winStreak >= 2) {
    const streakLabel = `${input.winStreak} 连胜`;
    ctx.font = `900 15px ${sansFont}`;
    const pillW = Math.ceil(ctx.measureText(streakLabel).width + 24);
    const pillX = heroLeftX + lvTextW + 14;
    if (pillX + pillW < innerX + innerW - 128) {
      ctx.fillStyle = '#FFF0DC';
      ctx.strokeStyle = '#DF6D1A';
      ctx.lineWidth = 1.8;
      roundRectPath(ctx, pillX, titleY - 14, pillW, 28, 14);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#B84A0C';
      ctx.textAlign = 'center';
      ctx.fillText(streakLabel, pillX + pillW * 0.5, titleY + 0.5);
    }
  }

  // 一行精简事实摘要（合并原第 5/6 区，杜绝“几箱/几只”重复两次）
  ctx.textAlign = 'left';
  ctx.font = `700 19px ${sansFont}`;
  ctx.fillStyle = '#534439';
  const summaryMaxW = resolvedStampCatId ? innerW - 156 : innerW - 44;
  ctx.fillText(
    `${skinSpec.name} · 共封 ${input.level.boxes.length} 箱 · 装满 ${totalCats} 只猫`,
    heroLeftX,
    220,
    summaryMaxW
  );

  // 战绩评价胶囊
  const statusText = resolvePackingStatusText(input);
  ctx.font = `900 16px ${sansFont}`;
  const statusW = Math.max(96, Math.ceil(ctx.measureText(statusText).width + 28));
  ctx.fillStyle = '#F3E7D4';
  ctx.strokeStyle = '#B69A76';
  ctx.lineWidth = 1.6;
  roundRectPath(ctx, heroLeftX, 246, statusW, 32, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#221E1D';
  ctx.textAlign = 'center';
  ctx.fillText(statusText, heroLeftX + statusW * 0.5, 262.5);

  // 右侧「猫猫亲签圆章」
  if (resolvedStampCatId) {
    const catSpec = getLoungeCatSpec(resolvedStampCatId);
    const badgeCx = innerX + innerW - 68;
    const badgeCy = 198;
    ctx.save();
    if (input.stampMaxedHeart) {
      ctx.strokeStyle = '#E08B1F';
      ctx.lineWidth = 3;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawLoungeCatAvatar(ctx, resolvedStampCatId, badgeCx, badgeCy, 39);
    ctx.fillStyle = input.stampMaxedHeart ? '#B8540A' : '#3A281E';
    ctx.font = `800 12.5px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      input.stampMaxedHeart ? `满心印·${catSpec.name}` : `印章·${catSpec.name}`,
      badgeCx,
      badgeCy + 52
    );
    ctx.restore();
  }

  // 朱砂红质检斜章（常驻战绩区右中位，与底部二维码彻底解耦共存！）
  const stamp = resolveStampBadge(input);
  ctx.save();
  ctx.translate(resolvedStampCatId ? innerX + innerW - 196 : innerX + innerW - 92, 260);
  ctx.rotate(-0.14);
  ctx.strokeStyle = '#C62828';
  ctx.fillStyle = 'rgba(198, 40, 40, 0.08)';
  ctx.lineWidth = 3;
  roundRectPath(ctx, -64, -24, 128, 48, 8);
  ctx.fill();
  ctx.stroke();

  ctx.lineWidth = 1.1;
  ctx.strokeStyle = 'rgba(198, 40, 40, 0.5)';
  roundRectPath(ctx, -58, -18, 116, 36, 5);
  ctx.stroke();

  ctx.fillStyle = '#C62828';
  ctx.font = `900 17.5px ${sansFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(stamp.title, 0, -5.5);
  ctx.font = `800 11px ${sansFont}`;
  ctx.fillText(stamp.subtitle, 0, 11);
  ctx.restore();

  // 高光口供条（触发时展示）或 精致快递条形码（常规局展示）
  const stripY = 302;
  const waybillCode = `CAT-${input.completedDateText.replace(/-/g, '')}-${input.level.id.toUpperCase()}`;

  if (input.confession) {
    const conf = input.confession;
    ctx.save();
    ctx.fillStyle = '#FFF5E1';
    ctx.strokeStyle = '#221E1D';
    ctx.lineWidth = 2.2;
    roundRectPath(ctx, innerX + 20, stripY, innerW - 40, 82, 11);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E87424';
    roundRectPath(ctx, innerX + 32, stripY + 9, 126, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 13.5px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(conf.badgeTag, innerX + 95, stripY + 20);

    ctx.fillStyle = '#7A6858';
    ctx.font = '700 12.5px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(waybillCode, innerX + innerW - 32, stripY + 20);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#221E1D';
    ctx.font = `900 18.5px ${sansFont}`;
    ctx.fillText(conf.headline, innerX + 32, stripY + 47, innerW - 64);

    ctx.fillStyle = '#B84A12';
    ctx.font = `800 16.5px ${sansFont}`;
    ctx.fillText(conf.catReply, innerX + 32, stripY + 70, innerW - 64);
    ctx.restore();
  } else {
    let bx = innerX + 26;
    const barEnd = innerX + innerW - 26;
    let seed = hashSeed(waybillCode) & 0x7fffffff;
    if (seed === 0) seed = 17;
    ctx.fillStyle = '#1E1B1A';
    while (bx < barEnd) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const bw = 2 + (seed % 6);
      const gap = 2 + ((seed >> 3) % 5);
      if (bx + bw < barEnd) {
        ctx.fillRect(bx, stripY + 4, bw, 46);
      }
      bx += bw + gap;
    }
    ctx.fillStyle = '#4A3D34';
    ctx.font = '700 16px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(waybillCode, width * 0.5, stripY + 68);
  }

  drawDashedRule(398);

  // === 段 3：本箱猫咪清单 + 容器俏皮短评（398..668） ===
  const portraitAreaY = 414;
  ctx.fillStyle = '#221E1D';
  ctx.font = `800 20px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('本箱猫咪清单', heroLeftX, portraitAreaY + 14);

  if (input.blameNoteCleared) {
    ctx.save();
    ctx.translate(innerX + innerW - 118, portraitAreaY + 14);
    ctx.rotate(-0.025);
    ctx.fillStyle = '#FFF3B0';
    ctx.strokeStyle = '#9C7A22';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, -96, -14, 192, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6B4C12';
    ctx.font = `800 13px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('这回顺利过关啦', 8, 0);
    ctx.save();
    ctx.translate(-80, 0);
    ctx.rotate(-0.2);
    drawVestIcon(ctx, 'paw', 0, 0, 6.2, '#D85A7A');
    ctx.restore();
    ctx.restore();
  }

  const breedCounts = new Map<CatBreedId, number>();
  for (const b of input.level.boxes) {
    breedCounts.set(b.color, (breedCounts.get(b.color) ?? 0) + b.capacity);
  }
  const entries = [...breedCounts.entries()];
  let dominantBreed: CatBreedId = 'orange';
  let maxBreedCount = -1;
  for (const [breed, count] of entries) {
    if (count > maxBreedCount) {
      maxBreedCount = count;
      dominantBreed = breed;
    }
  }

  const cardSpan = (innerW - 40) / Math.max(1, entries.length);
  const catScale =
    entries.length <= 3 ? 1.24 : entries.length === 4 ? 1.05 : 0.88;

  entries.forEach(([breed, count], idx) => {
    const cx = innerX + 20 + cardSpan * (idx + 0.5);
    const cy = portraitAreaY + 104;

    ctx.fillStyle = '#F3ECE0';
    roundRectPath(ctx, cx - cardSpan * 0.44, cy - 58, cardSpan * 0.88, 124, 12);
    ctx.fill();

    ctx.save();
    ctx.translate(cx + 3, cy - 10);
    ctx.scale(catScale, catScale);
    drawOrientedTrueCat(ctx, {
      breed,
      bodyLengthPx: 56,
      bodyWidthPx: 38,
      timeSec: 0,
      phaseSeed: idx,
      airplaneEarsAmount: 0,
      stretchScaleX: 1,
      buttWiggleOffsetPx: 0,
      pawTucked: true,
      puffedUp: false,
    });
    ctx.restore();

    ctx.fillStyle = '#221E1D';
    ctx.font = entries.length >= 5 ? `800 15.5px ${sansFont}` : `800 17px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${BREED_META[breed].name} ×${count}`, cx, cy + 48, cardSpan * 0.82);
  });

  // 容器俏皮短评单行条（收拢原底部冗杂备注，释放底部推广区空间）
  const remarkSeed = hashSeed(`${input.level.id}:${totalCats}:${input.containerSkin}`);
  const remarkText = resolveContainerBreedRemark(
    input.containerSkin,
    dominantBreed,
    remarkSeed
  );
  const remarkBarY = 598;
  ctx.fillStyle = '#F5EDE0';
  ctx.strokeStyle = '#DFCFB7';
  ctx.lineWidth = 1.4;
  roundRectPath(ctx, innerX + 20, remarkBarY, innerW - 40, 44, 10);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#221E1D';
  roundRectPath(ctx, innerX + 30, remarkBarY + 9, 52, 26, 6);
  ctx.fill();
  ctx.fillStyle = '#FCF9F2';
  ctx.font = `800 13.5px ${sansFont}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('备注', innerX + 56, remarkBarY + 22.5);

  ctx.fillStyle = '#4B3C31';
  ctx.font = `700 17px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(remarkText, innerX + 94, remarkBarY + 22.5, innerW - 126);

  // === 段 4：撕票式底部「扫码推广回执联」（668..890，222px 充裕高度） ===
  drawDashedRule(tearY, [9, 6], '#3A2E26');

  const stubCenterY = (tearY + innerBottom) * 0.5; // 779
  const hasRealMpCode =
    input.platform !== 'xhs' && getImgDims(input.miniProgramCodeImage) !== null;
  const challengeHook = resolveChallengeHookText(input);

  // 左侧品牌与拉新引导
  const promoLeftX = innerX + 24;
  const promoMaxW = hasRealMpCode ? innerW - 216 : innerW - 160;

  // 顶部平台标签 + 出单日期
  const platformTag =
    input.platform === 'xhs' ? '小红书小工具' : '微信小游戏';
  ctx.font = `900 13.5px ${sansFont}`;
  const tagW = Math.ceil(ctx.measureText(platformTag).width + 22);
  ctx.fillStyle = '#221E1D';
  roundRectPath(ctx, promoLeftX, tearY + 28, tagW, 26, 7);
  ctx.fill();
  ctx.fillStyle = '#FFB74D';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(platformTag, promoLeftX + tagW * 0.5, tearY + 41.5);

  ctx.fillStyle = '#7A6857';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(input.completedDateText, promoLeftX + tagW + 12, tearY + 41.5);

  // 品牌大标题
  ctx.fillStyle = '#221E1D';
  ctx.font = `900 32px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.fillText('猫猫钻纸箱', promoLeftX, tearY + 90, promoMaxW);

  // 挑战钩子（绝对不含步数概念）
  ctx.fillStyle = '#B84A12';
  ctx.font = `800 19px ${sansFont}`;
  ctx.fillText(challengeHook, promoLeftX, tearY + 132, promoMaxW);

  // 底部明确行动号召（避免与上方主标题重复输出裸游戏名）
  ctx.fillStyle = '#534439';
  ctx.font = `700 15.5px ${sansFont}`;
  if (hasRealMpCode) {
    const ctaText = '长按识别右侧小程序码 · 即刻开玩';
    ctx.fillText(ctaText, promoLeftX, tearY + 170, promoMaxW - 16);
    const ctaW = Math.min(promoMaxW - 16, ctx.measureText(ctaText).width);
    drawRightTriangle(ctx, promoLeftX + ctaW + 8, tearY + 170, 9, '#DF6D1A');
  } else {
    const customBrand = input.footerBrandText?.trim();
    const searchCta =
      customBrand && customBrand !== '猫猫钻纸箱'
        ? customBrand
        : input.platform === 'xhs'
          ? '小红书搜「猫猫钻纸箱」立即开玩'
          : '微信搜「猫猫钻纸箱」立即开玩';
    ctx.fillText(searchCta, promoLeftX, tearY + 170, promoMaxW);
  }

  // 右侧高辨识度推广扫码框（156×156 白色静区方框 + 四角热敏定位角标，兼容太阳码与方形二维码，零裁切！）
  if (hasRealMpCode && input.miniProgramCodeImage) {
    const boxSize = 156;
    const boxX = innerX + innerW - 22 - boxSize; // 472
    const boxY = Math.round(stubCenterY - boxSize * 0.5); // 701

    ctx.save();
    ctx.shadowColor = 'rgba(42, 26, 12, 0.14)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#C9B190';
    ctx.lineWidth = 1.8;
    roundRectPath(ctx, boxX, boxY, boxSize, boxSize, 14);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 保留 8px 纯白静区确保微信长按 100% 识别
    const pad = 8;
    const codeSize = boxSize - pad * 2; // 140
    ctx.drawImage(
      input.miniProgramCodeImage,
      boxX + pad,
      boxY + pad,
      codeSize,
      codeSize
    );

    // 热敏扫码四角取景角标
    const arm = 14;
    const inset = -4;
    ctx.save();
    ctx.strokeStyle = '#221E1D';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    const corners: Array<[number, number, number, number]> = [
      [boxX + inset, boxY + inset, 1, 1],
      [boxX + boxSize - inset, boxY + inset, -1, 1],
      [boxX + inset, boxY + boxSize - inset, 1, -1],
      [boxX + boxSize - inset, boxY + boxSize - inset, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * arm, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * arm);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // 非扫码端或未配置太阳码时绘制邮戳风「喵急送」爪印圆章（不与右上猫头像重复，也绝不画假二维码）
    const sealCx = innerX + innerW - 78;
    const sealCy = stubCenterY;
    ctx.save();
    ctx.translate(sealCx, sealCy);
    ctx.rotate(-0.12);
    ctx.fillStyle = '#FFFDF9';
    ctx.strokeStyle = '#B89B76';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = '#C9B190';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    drawVestIcon(ctx, 'paw', 0, -10, 14, '#D97228');
    ctx.fillStyle = '#5C4330';
    ctx.font = `900 13px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('喵急送', 0, 14);
    ctx.fillStyle = '#8C725A';
    ctx.font = `700 10px ${sansFont}`;
    ctx.fillText('已签收', 0, 28);
    ctx.restore();
  }
}

/**
 * H5 便利包装：在临时 DOM Canvas 上绘制并导出 720×960 PNG DataURL
 */
export function renderCatExpressReceiptDataUrl(input: ReceiptPosterInput): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = RECEIPT_WIDTH;
  canvas.height = RECEIPT_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawCatExpressReceipt(ctx, input);
  return canvas.toDataURL('image/png');
}
