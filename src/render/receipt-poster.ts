import { CONTAINER_SKINS } from '../core/containers.ts';
import {
  BREED_META,
  type CatBreedId,
  type ContainerSkinId,
  type LevelDefinition,
} from '../core/types.ts';
import { drawOrientedTrueCat, roundRectPath } from './cat-art.ts';

export interface ReceiptPosterInput {
  level: LevelDefinition;
  moveCount: number;
  attemptCount: number;
  revivesUsed: number;
  containerSkin: ContainerSkinId;
  completedDateText: string;
}

/**
 * 纯 Canvas 2D 生成 3:4 热敏纸风格《猫快递面单》晒单梗图（720×960 PNG DataURL）
 */
export function renderCatExpressReceiptDataUrl(input: ReceiptPosterInput): string {
  const width = 720;
  const height = 960; // 严格 3:4 比例，适配小红书/朋友圈竖图传播
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // 1. 暖木底衬背景
  ctx.fillStyle = '#E5D5BC';
  ctx.fillRect(0, 0, width, height);

  // 2. 热敏纸主体 + 上下锯齿撕纸边缘
  const paperX = 44;
  const paperY = 36;
  const paperW = width - 88;
  const paperH = height - 72;

  ctx.save();
  ctx.shadowColor = 'rgba(42, 26, 12, 0.22)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;

  ctx.fillStyle = '#FCF9F2';
  ctx.beginPath();
  ctx.moveTo(paperX, paperY + 12);
  const teethCount = 26;
  for (let i = 0; i <= teethCount; i++) {
    const tx = paperX + (i / teethCount) * paperW;
    const ty = paperY + (i % 2 === 0 ? 12 : 0);
    ctx.lineTo(tx, ty);
  }
  ctx.lineTo(paperX + paperW, paperY + paperH - 12);
  for (let i = teethCount; i >= 0; i--) {
    const tx = paperX + (i / teethCount) * paperW;
    const ty = paperY + paperH - (i % 2 === 0 ? 12 : 0);
    ctx.lineTo(tx, ty);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 热敏黑框内线
  const innerX = paperX + 26;
  const innerW = paperW - 52;
  ctx.strokeStyle = '#221E1D';
  ctx.lineWidth = 3;
  ctx.strokeRect(innerX, paperY + 34, innerW, paperH - 68);

  // 3. 顶部特快猫头栏
  ctx.fillStyle = '#221E1D';
  ctx.fillRect(innerX, paperY + 34, innerW, 74);

  ctx.fillStyle = '#FCF9F2';
  ctx.font = '900 32px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('喵急送 · 猫快递面单', innerX + 20, paperY + 71);

  ctx.fillStyle = '#FFB74D';
  roundRectPath(ctx, innerX + innerW - 156, paperY + 50, 138, 42, 8);
  ctx.fill();
  ctx.fillStyle = '#221E1D';
  ctx.font = '900 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('特快液态件', innerX + innerW - 87, paperY + 71);

  // 4. 条形码与单号区
  const barcodeY = paperY + 126;
  const waybillCode = `CAT-${input.completedDateText.replace(/-/g, '')}-${input.level.id.toUpperCase()}`;

  let bx = innerX + 24;
  const barEnd = innerX + innerW - 24;
  let seed = 17;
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

  ctx.fillStyle = '#221E1D';
  ctx.textAlign = 'left';
  ctx.font = '900 26px "PingFang SC", sans-serif';
  const lvBadge =
    input.level.levelNumber > 0 ? `主线 Lv.${input.level.levelNumber}` : '每日残局';
  ctx.fillText(`${lvBadge} · 《${input.level.title}》`, innerX + 22, infoY + 16);

  ctx.font = '600 19px "PingFang SC", sans-serif';
  ctx.fillStyle = '#4E433B';
  ctx.fillText(
    `装载规格：${input.level.cols}×${input.level.rows} 盘面  |  共封 ${input.level.boxes.length} 箱 (${totalCats} 只真猫)`,
    innerX + 22,
    infoY + 54
  );
  ctx.fillText(`使用容器：【${skinSpec.name}】`, innerX + 22, infoY + 88);

  drawDashedRule(infoY + 116);

  // 三宫格核心战绩大数字
  const statY = infoY + 136;
  const colW = innerW / 3;
  const stats = [
    { label: '通关步数', val: `${input.moveCount} 步` },
    { label: '尝试局数', val: `第 ${input.attemptCount} 次` },
    {
      label: '零氪/救场',
      val: input.revivesUsed === 0 ? '一命零救场' : `救场 ${input.revivesUsed} 次`,
    },
  ];

  stats.forEach((st, idx) => {
    const cx = innerX + colW * (idx + 0.5);
    ctx.fillStyle = '#6D5D50';
    ctx.font = '700 17px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(st.label, cx, statY + 16);

    ctx.fillStyle = '#221E1D';
    ctx.font = '900 26px "PingFang SC", sans-serif';
    ctx.fillText(st.val, cx, statY + 54);
  });

  drawDashedRule(statY + 84);

  // 6. 装箱猫咪肖像清单区（绘制本关登场的真猫品种插画！）
  const portraitAreaY = statY + 108;
  ctx.fillStyle = '#221E1D';
  ctx.font = '800 20px "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('本单装箱花色验视记录：', innerX + 22, portraitAreaY + 16);

  const breedCounts = new Map<CatBreedId, number>();
  for (const b of input.level.boxes) {
    breedCounts.set(b.color, (breedCounts.get(b.color) ?? 0) + b.capacity);
  }
  const entries = [...breedCounts.entries()];
  const cardSpan = (innerW - 40) / Math.max(1, entries.length);

  entries.forEach(([breed, count], idx) => {
    const cx = innerX + 20 + cardSpan * (idx + 0.5);
    const cy = portraitAreaY + 96;

    ctx.fillStyle = '#F3ECE0';
    roundRectPath(ctx, cx - cardSpan * 0.44, cy - 52, cardSpan * 0.88, 118, 12);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy - 8);
    ctx.scale(1.25, 1.25);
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
    ctx.font = '800 17px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${BREED_META[breed].name} ×${count}`, cx, cy + 46);
  });

  // 7. 底部热敏签收寄语 + 斜盖朱砂红质检方章
  const footerY = portraitAreaY + 196;
  drawDashedRule(footerY);

  ctx.fillStyle = '#221E1D';
  ctx.font = '800 19px "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('备注：内含液态猫吐司 · 请备好小鱼干签收', innerX + 22, footerY + 38);
  ctx.fillStyle = '#6D5D50';
  ctx.font = '600 15px monospace';
  ctx.fillText(`出单日期：${input.completedDateText} | 猫猫钻纸箱`, innerX + 22, footerY + 72);

  // 朱砂红斜章（置于右下留白区，不遮挡花色肖像文字）
  ctx.save();
  ctx.translate(innerX + innerW - 96, footerY + 52);
  ctx.rotate(-0.15);
  ctx.strokeStyle = '#C62828';
  ctx.fillStyle = 'rgba(198, 40, 40, 0.1)';
  ctx.lineWidth = 3.5;
  roundRectPath(ctx, -70, -28, 140, 56, 9);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#C62828';
  ctx.font = '900 20px "PingFang SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('金牌装猫官', 0, -7);
  ctx.font = '800 12px monospace';
  ctx.fillText('CAT PACKER PASS', 0, 13);
  ctx.restore();

  return canvas.toDataURL('image/png');
}
