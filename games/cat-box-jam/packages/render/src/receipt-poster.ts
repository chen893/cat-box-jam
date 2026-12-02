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
  moveCount: number;
  attemptCount: number;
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
  const blocked = input.blockedCount ?? 0;
  if (input.isDaily || input.level.levelNumber === 0) {
    return { title: '今日已签收', subtitle: 'DAILY PASSED' };
  }
  if (input.level.levelNumber === 60 && input.allMainCleared !== false) {
    return { title: '总仓大满贯', subtitle: 'ALL CLEAR' };
  }
  if (input.clutchEscape && input.revivesUsed === 0) {
    return { title: '极限卡点王', subtitle: 'CLUTCH MASTER' };
  }
  if (input.revivesUsed === 0 && blocked === 0) {
    return { title: '液态猫大师', subtitle: 'PURR-FECT' };
  }
  if (input.revivesUsed > 0) {
    return { title: '差点爆仓', subtitle: 'SAVED IN TIME' };
  }
  return { title: '金牌装猫官', subtitle: 'CAT PACKER PASS' };
}

function resolvePackingStatusText(input: ReceiptPosterInput): string {
  if (input.revivesUsed > 0) {
    return `救场 ${input.revivesUsed} 次`;
  }
  if (input.clutchEscape) {
    return '极限零救场';
  }
  if ((input.blockedCount ?? 0) === 0) {
    return '零撞臀直达';
  }
  return '一命零救场';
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
      if (dominantBreed === 'orange') {
        return pick([
          '180度焦糖大橘吐司 · 切勿倒置',
          '大橘已烤出酥脆双下巴 · 轻拿轻放',
          '焦糖蜜橘特快内胆 · 刚出炉烫手',
        ]);
      }
      if (dominantBreed === 'void') {
        return pick([
          '180度焦香玄猫吐司 · 并非烤糊',
          '黑芝麻流心内胆件 · 请勿摇晃',
        ]);
      }
      return pick([
        `180度液态${breedName}吐司 · 切勿倒置`,
        `金黄酥脆${breedName}特快 · 请备冻干签收`,
      ]);
    case 'open_laptop':
      return pick([
        `收件人电脑已被${breedName}踩出 Ctrl+Alt+喵`,
        `${breedName}正趴在暖风口帮您狂按 Enter`,
        '严禁合盖 · 内含正在替您写周报的主子',
      ]);
    case 'supermarket_bag':
      return pick([
        `内含哗啦啦响袋${breedName} · 一拎就打呼噜`,
        '超市特供响袋诱捕件 · 拆袋请备罐头',
        `${breedName}拒绝离开塑料袋 · 建议连袋签收`,
      ]);
    case 'torn_shoebox':
      return pick([
        `明明小两号硬要塞满的液态${breedName}`,
        `${breedName}已将破角运动鞋盒撑成圆吐司`,
        '高密度压缩鞋盒件 · 开盖小心毛团弹出',
      ]);
    case 'felt_nest':
      return pick([
        `软糯毛毡猫窝件 · ${breedName}一坐就不想出窝`,
        `暖绒绒毛毡特快 · 内含满电呼噜声`,
      ]);
    case 'lucky_pouch':
      return pick([
        `招财金绳特快袋 · ${breedName}替你把好运塞满`,
        `旺运锦袋封口完毕 · 今日打包逢抽必顺`,
      ]);
    case 'standard_carton':
    default:
      return pick([
        `内含高纯度${breedName}液态吐司 · 请备冻干签收`,
        `${breedName}已主动钻箱就位 · 封箱胶带已贴牢`,
        `特快瓦楞老家件 · 开箱即收获呼噜一团`,
      ]);
  }
}

/**
 * 纯 Canvas 2D 绘制 3:4 热敏纸风格《猫快递面单》（720×960 逻辑坐标系，零 DOM 依赖，H5 与微信小游戏共用）
 */
export function drawCatExpressReceipt(
  ctx: CanvasRenderingContext2D,
  input: ReceiptPosterInput
): void {
  const width = RECEIPT_WIDTH;
  const height = RECEIPT_HEIGHT; // 严格 3:4 比例，适配小红书/朋友圈竖图传播
  const blockedCount = input.blockedCount ?? 0;

  // 1. 暖木底衬背景
  ctx.fillStyle = '#E5D5BC';
  ctx.fillRect(0, 0, width, height);

  // 2. 热敏纸主体 + 上下精细锯齿撕纸边缘
  const paperX = 44;
  const paperY = 36;
  const paperW = width - 88;
  const paperH = height - 72;

  const tracePaperPath = (): void => {
    ctx.beginPath();
    ctx.moveTo(paperX, paperY + 11);
    const teethCount = 34;
    for (let i = 0; i <= teethCount; i++) {
      const tx = paperX + (i / teethCount) * paperW;
      const ty = paperY + (i % 2 === 0 ? 11 : 0);
      ctx.lineTo(tx, ty);
    }
    ctx.lineTo(paperX + paperW, paperY + paperH - 11);
    for (let i = teethCount; i >= 0; i--) {
      const tx = paperX + (i / teethCount) * paperW;
      const ty = paperY + paperH - (i % 2 === 0 ? 11 : 0);
      ctx.lineTo(tx, ty);
    }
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

  // 热敏纸微纸纹噪点 + 顶部撕纸压痕（确定性伪随机，极克制不影响清晰度）
  ctx.save();
  tracePaperPath();
  ctx.clip();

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
    hashSeed(`${input.level.id}-${input.completedDateText}-${input.moveCount}`) || 97;
  for (let i = 0; i < 420; i++) {
    grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0;
    const gx = paperX + ((grainSeed & 0xffff) / 0xffff) * paperW;
    grainSeed = (Math.imul(grainSeed, 1664525) + 1013904223) >>> 0;
    const gy = paperY + 12 + ((grainSeed & 0xffff) / 0xffff) * (paperH - 24);
    const radius = 0.7 + ((grainSeed >>> 20) % 3) * 0.45;
    const alpha = 0.025 + ((grainSeed >>> 24) % 4) * 0.009;
    ctx.fillStyle =
      i % 3 === 0
        ? `rgba(148, 118, 86, ${alpha.toFixed(3)})`
        : `rgba(88, 72, 56, ${alpha.toFixed(3)})`;
    ctx.fillRect(gx, gy, radius, radius);
  }

  // 极浅热敏纸滚轮压痕线
  ctx.strokeStyle = 'rgba(136, 110, 82, 0.07)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 7]);
  ctx.beginPath();
  ctx.moveTo(paperX + 10, paperY + 21);
  ctx.lineTo(paperX + paperW - 10, paperY + 21);
  ctx.stroke();
  ctx.restore();

  // 热敏黑框内线
  const innerX = paperX + 26;
  const innerW = paperW - 52;
  ctx.strokeStyle = '#221E1D';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX, paperY + 34, innerW, paperH - 68);

  const sansFont = '"PingFang SC", "Microsoft YaHei", sans-serif';

  // 3. 顶部特快猫头栏
  ctx.fillStyle = '#221E1D';
  ctx.fillRect(innerX, paperY + 34, innerW, 74);

  ctx.fillStyle = '#FCF9F2';
  ctx.font = `900 32px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('喵急送 · 猫快递面单', innerX + 20, paperY + 71);

  ctx.fillStyle = '#FFB74D';
  roundRectPath(ctx, innerX + innerW - 156, paperY + 50, 138, 42, 8);
  ctx.fill();
  ctx.fillStyle = '#221E1D';
  ctx.font = `900 20px ${sansFont}`;
  ctx.textAlign = 'center';
  ctx.fillText(input.isDaily ? '限定残局件' : '特快液态件', innerX + innerW - 87, paperY + 71);

  // 4. 高光「本局猫的口供」区（有口供时取代条形码占最显眼位；普通局保留经典条形码）
  const barcodeY = paperY + 126;
  const waybillCode = `CAT-${input.completedDateText.replace(/-/g, '')}-${input.level.id.toUpperCase()}`;

  if (input.confession) {
    const conf = input.confession;
    ctx.save();
    ctx.fillStyle = '#FFF5E1';
    ctx.strokeStyle = '#221E1D';
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, innerX + 18, barcodeY - 4, innerW - 36, 92, 12);
    ctx.fill();
    ctx.stroke();

    // 左上角高光口供标签
    ctx.fillStyle = '#E87424';
    roundRectPath(ctx, innerX + 30, barcodeY + 6, 134, 24, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 14px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(conf.badgeTag, innerX + 97, barcodeY + 18);

    // 右上角紧凑单号
    ctx.fillStyle = '#7A6858';
    ctx.font = '700 13px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(waybillCode, innerX + innerW - 30, barcodeY + 18);

    // 两行大字口供（聊天缩略图也能一眼读懂！）
    ctx.textAlign = 'left';
    ctx.fillStyle = '#221E1D';
    ctx.font = `900 20px ${sansFont}`;
    ctx.fillText(conf.headline, innerX + 30, barcodeY + 48, innerW - 60);

    ctx.fillStyle = '#B84A12';
    ctx.font = `800 18px ${sansFont}`;
    ctx.fillText(conf.catReply, innerX + 30, barcodeY + 74, innerW - 60);
    ctx.restore();
  } else {
    let bx = innerX + 24;
    const barEnd = innerX + innerW - 24;
    let seed = hashSeed(waybillCode) & 0x7fffffff;
    if (seed === 0) seed = 17;
    ctx.fillStyle = '#1E1B1A';
    while (bx < barEnd) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const bw = 2 + (seed % 6);
      const gap = 2 + ((seed >> 3) % 5);
      if (bx + bw < barEnd) {
        ctx.fillRect(bx, barcodeY, bw, 56);
      }
      bx += bw + gap;
    }

    ctx.font = '700 18px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(waybillCode, width * 0.5, barcodeY + 76);
  }

  // 横向虚线分割线
  const drawDashedRule = (ry: number): void => {
    ctx.save();
    ctx.strokeStyle = '#221E1D';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(innerX, ry);
    ctx.lineTo(innerX + innerW, ry);
    ctx.stroke();
    ctx.restore();
  };

  drawDashedRule(barcodeY + 98);

  // 5. 收寄件人与关卡指标双栏表格
  const infoY = barcodeY + 122;
  const skinSpec =
    CONTAINER_SKINS.find((s) => s.id === input.containerSkin) ?? CONTAINER_SKINS[0]!;
  const totalCats =
    input.level.cats.length +
    input.level.tunnels.reduce((acc, t) => acc + t.queue.length, 0);

  const resolvedStampCatId = input.stampCatId ?? input.featuredCatId;
  ctx.fillStyle = '#221E1D';
  ctx.textAlign = 'left';
  ctx.font = `900 28px ${sansFont}`;
  const lvBadge =
    input.level.levelNumber > 0 ? `主线 Lv.${input.level.levelNumber}` : '每日残局';
  const infoTextMaxW = resolvedStampCatId ? innerW - 144 : innerW - 44;
  ctx.fillText(`${lvBadge} · 《${input.level.title}》`, innerX + 22, infoY + 16, infoTextMaxW);

  ctx.font = `700 20px ${sansFont}`;
  ctx.fillStyle = '#4E433B';
  ctx.fillText(
    `装载规格：${input.level.cols}×${input.level.rows} 盘面  |  共封 ${input.level.boxes.length} 箱 (${totalCats} 只真猫)`,
    innerX + 22,
    infoY + 54,
    infoTextMaxW
  );
  ctx.fillText(`使用容器：【${skinSpec.name}】`, innerX + 22, infoY + 88, infoTextMaxW);

  // 右侧「猫猫亲签印章」圆章（支持独立 stampCatId 与满心金边勋章环）
  if (resolvedStampCatId) {
    const catSpec = getLoungeCatSpec(resolvedStampCatId);
    const badgeCx = innerX + innerW - 68;
    const badgeCy = infoY + 46;
    ctx.save();
    if (input.stampMaxedHeart) {
      ctx.strokeStyle = '#E08B1F';
      ctx.lineWidth = 3.2;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.arc(badgeCx, badgeCy, 47, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    drawLoungeCatAvatar(ctx, resolvedStampCatId, badgeCx, badgeCy, 42);
    ctx.fillStyle = input.stampMaxedHeart ? '#B8540A' : '#3A281E';
    ctx.font = `800 12.5px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      input.stampMaxedHeart ? `满心印·${catSpec.name}` : `印章·${catSpec.name}`,
      badgeCx,
      badgeCy + 55
    );
    ctx.restore();
  }

  drawDashedRule(infoY + 116);

  // 三宫格核心战绩大数字（去出戏：改为“封箱状态”）
  const statY = infoY + 136;
  const colW = innerW / 3;
  const stats = [
    { label: '通关步数', val: `${input.moveCount} 步` },
    { label: '尝试局数', val: `第 ${input.attemptCount} 次` },
    {
      label: '封箱状态',
      val: resolvePackingStatusText(input),
    },
  ];

  stats.forEach((st, idx) => {
    const cx = innerX + colW * (idx + 0.5);
    ctx.fillStyle = '#6D5D50';
    ctx.font = `700 17px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.fillText(st.label, cx, statY + 16);

    ctx.fillStyle = '#221E1D';
    ctx.font = `900 25px ${sansFont}`;
    ctx.fillText(st.val, cx, statY + 54);
  });

  drawDashedRule(statY + 84);

  // 6. 装箱猫咪肖像清单区（绘制本关登场的真猫品种插画！）
  const portraitAreaY = statY + 108;
  ctx.fillStyle = '#221E1D';
  ctx.font = `800 20px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.fillText('本单装箱花色验视记录：', innerX + 22, portraitAreaY + 16);

  // 失败「猫签锅便签」同一关赢下后的翻面销条双爪印（置于验视标题右侧留白位，绝不遮挡容器名称！）
  if (input.blameNoteCleared) {
    ctx.save();
    ctx.translate(innerX + innerW - 134, portraitAreaY + 14);
    ctx.rotate(-0.025);
    ctx.fillStyle = '#FFF3B0';
    ctx.strokeStyle = '#9C7A22';
    ctx.lineWidth = 1.6;
    roundRectPath(ctx, -112, -15, 224, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#6B4C12';
    ctx.font = `800 13px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('上次占的座，今天腾干净啦', 8, 0);
    ctx.save();
    ctx.translate(-96, 0);
    ctx.rotate(-0.2);
    ctx.fillStyle = '#E06B88';
    drawVestIcon(ctx, 'paw', 0, 0, 6.5);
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
    entries.length <= 3 ? 1.22 : entries.length === 4 ? 1.04 : 0.88;

  entries.forEach(([breed, count], idx) => {
    const cx = innerX + 20 + cardSpan * (idx + 0.5);
    const cy = portraitAreaY + 96;

    ctx.fillStyle = '#F3ECE0';
    roundRectPath(ctx, cx - cardSpan * 0.44, cy - 52, cardSpan * 0.88, 118, 12);
    ctx.fill();

    ctx.save();
    ctx.translate(cx + 3, cy - 8);
    ctx.scale(catScale, catScale);
    drawOrientedTrueCat(ctx, {
      breed,
      bodyLengthPx: 56,
      bodyWidthPx: 38,
      timeSec: 0,
      phaseSeed: idx,
      sleeping: false,
      paperBag: false,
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
    ctx.fillText(`${BREED_META[breed].name} ×${count}`, cx, cy + 46, cardSpan * 0.82);
  });

  // 7. 底部容器×猫种动态备注（修复被 featuredCatId 短路覆盖的 Bug）+ 哈气/亲签备注 + 动态朱砂红质检方章/太阳码
  const footerY = portraitAreaY + 196;
  drawDashedRule(footerY);

  const remarkSeed = hashSeed(`${input.level.id}:${input.moveCount}:${input.containerSkin}`);
  const remarkText = resolveContainerBreedRemark(
    input.containerSkin,
    dominantBreed,
    remarkSeed
  );
  const hasRealMpCode =
    input.platform !== 'xhs' && getImgDims(input.miniProgramCodeImage) !== null;
  const leftTextMaxW = innerW - (hasRealMpCode ? 216 : 196);

  ctx.fillStyle = '#221E1D';
  ctx.font = `800 19.5px ${sansFont}`;
  ctx.textAlign = 'left';
  ctx.fillText(`备注：${remarkText}`, innerX + 22, footerY + 32, leftTextMaxW);

  const drawDateLine = (dy: number, fontSize: number): void => {
    let cursorX = innerX + 22;
    const maxRight = innerX + 22 + leftTextMaxW;
    ctx.fillStyle = '#6D5D50';
    ctx.textAlign = 'left';

    ctx.font = `600 ${fontSize}px ${sansFont}`;
    const prefix = '出单日期：';
    ctx.fillText(prefix, cursorX, dy);
    cursorX += ctx.measureText(prefix).width;

    ctx.font = `700 ${fontSize}px monospace`;
    ctx.fillText(input.completedDateText, cursorX, dy);
    cursorX += ctx.measureText(input.completedDateText).width;

    ctx.font = `600 ${fontSize}px ${sansFont}`;
    const brandText =
      input.footerBrandText ??
      (input.platform === 'xhs'
        ? '小红书搜「猫猫钻纸箱」'
        : '微信小游戏 · 猫猫钻纸箱');
    const suffix = ` | ${brandText}`;
    const remainingW = Math.max(40, maxRight - cursorX);
    ctx.fillText(suffix, cursorX, dy, remainingW);
  };

  if (blockedCount >= 3) {
    ctx.fillStyle = '#A63A14';
    ctx.font = `700 15.5px ${sansFont}`;
    ctx.fillText(
      `验视记录：被哈气 ${blockedCount} 次，建议备好小鱼干防身`,
      innerX + 22,
      footerY + 66,
      leftTextMaxW
    );
    drawDateLine(footerY + 98, 15);
  } else if (resolvedStampCatId) {
    const stampSpec = getLoungeCatSpec(resolvedStampCatId);
    ctx.fillStyle = '#7A5634';
    ctx.font = `700 15.5px ${sansFont}`;
    ctx.fillText(stampSpec.receiptRemark, innerX + 22, footerY + 66, leftTextMaxW);
    drawDateLine(footerY + 98, 15);
  } else {
    drawDateLine(footerY + 74, 15.5);
  }

  // 右下留白区：若注入了正式微信小程序太阳码则绘制太阳码圆框，否则绘制动态朱砂红斜章
  if (hasRealMpCode && input.miniProgramCodeImage) {
    const codeCx = innerX + innerW - 74;
    const codeCy = footerY + 62;
    const codeR = 46;
    ctx.save();
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#C9B190';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(codeCx, codeCy, codeR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(codeCx, codeCy, codeR - 4, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      input.miniProgramCodeImage,
      codeCx - (codeR - 4),
      codeCy - (codeR - 4),
      (codeR - 4) * 2,
      (codeR - 4) * 2
    );
    ctx.restore();
  } else {
    const stamp = resolveStampBadge(input);
    ctx.save();
    ctx.translate(innerX + innerW - 94, footerY + 60);
    ctx.rotate(-0.14);
    ctx.strokeStyle = '#C62828';
    ctx.fillStyle = 'rgba(198, 40, 40, 0.09)';
    ctx.lineWidth = 3.4;
    roundRectPath(ctx, -74, -30, 148, 60, 9);
    ctx.fill();
    ctx.stroke();

    ctx.lineWidth = 1.1;
    ctx.strokeStyle = 'rgba(198, 40, 40, 0.55)';
    roundRectPath(ctx, -68, -24, 136, 48, 6);
    ctx.stroke();

    ctx.fillStyle = '#C62828';
    ctx.font = `900 20px ${sansFont}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stamp.title, 0, -7);
    ctx.font = '800 11.5px monospace';
    ctx.fillText(stamp.subtitle, 0, 13);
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
