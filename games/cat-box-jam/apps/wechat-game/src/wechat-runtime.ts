import {
  normalizeLoungeCatId,
  type GameStatus,
  type LoungeCatId,
} from '@cat-box-jam/core';
import type { ExecutableReviveChoice } from '@cat-box-jam/session';
import type { WxShareAppMessagePayload } from './wx-types.ts';

export const DEAD_END_MODAL_DELAY_MS = 260;
export const VICTORY_MODAL_DELAY_MS = 1300;
export const DEAD_END_MODAL_MAX_DELAY_MS = 520;
export const VICTORY_MODAL_MAX_DELAY_MS = 1550;
export const TERMINAL_ANIM_SETTLE_PAD_MS = 24;

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 死局可执行复活方案缓存：
 * 严格按 sessionId + stateVersion 维度缓存，避免 60fps 渲染循环每帧重复触发 A* 求解；
 * 离开 lost 状态、重玩、切关或复活后自动清空。
 */
export class DeadEndReviveCache {
  private cacheKey: string | null = null;
  private cachedChoices: ExecutableReviveChoice[] = [];

  getChoices(
    sessionId: number,
    stateVersion: number,
    status: GameStatus,
    compute: () => ExecutableReviveChoice[]
  ): readonly ExecutableReviveChoice[] {
    if (status !== 'lost') {
      this.clear();
      return this.cachedChoices;
    }
    const key = `${sessionId}:${stateVersion}`;
    if (this.cacheKey === key) {
      return this.cachedChoices;
    }
    this.cachedChoices = compute();
    this.cacheKey = key;
    return this.cachedChoices;
  }

  clear(): void {
    this.cacheKey = null;
    this.cachedChoices = [];
  }
}

export interface WechatReviveButtonViewModel {
  choice: ExecutableReviveChoice;
  title: string;
  subtitle: string;
  badgeText: string;
  isFree: boolean;
  usesDailyQuotaFallback: boolean;
}

/**
 * 过滤微信壳当前可展示的复活方案（最多 2 项）：
 * - 已配置流量主广告位时：全部保留（首救限免或看视频）；
 * - 未配置流量主广告位时：优雅回退每日限免额度（3 次/日），额度耗尽则仅保留限免项，绝不展示无响应按钮。
 */
export function filterWechatReviveChoices(
  choices: readonly ExecutableReviveChoice[],
  hasRewardedAdUnit: boolean,
  dailyQuotaRemaining = 0
): ExecutableReviveChoice[] {
  return choices
    .filter(
      (choice) =>
        choice.isFreeOnce || hasRewardedAdUnit || dailyQuotaRemaining > 0
    )
    .slice(0, 2);
}

/**
 * 将可执行复活方案映射为微信 Canvas 弹窗清晰的双行文案与纯 IAA 角标（限免 / 免费N / 看视频）。
 */
export function formatWechatReviveChoice(
  choice: ExecutableReviveChoice,
  hasRewardedAdUnit = true,
  dailyQuotaRemaining = 0
): WechatReviveButtonViewModel {
  const isFreeOnce = Boolean(choice.isFreeOnce);
  const usesDailyQuotaFallback = !isFreeOnce && !hasRewardedAdUnit;
  const isFree = isFreeOnce || usesDailyQuotaFallback;
  const badgeText = isFreeOnce
    ? '限免'
    : usesDailyQuotaFallback
      ? `免费 ${Math.max(1, dailyQuotaRemaining)}`
      : '看视频';
  if (choice.type === 'magnet') {
    return {
      choice,
      title: '精准吸猫',
      subtitle: '吸走 1 只同色猫直接封箱连消',
      badgeText,
      isFree,
      usesDailyQuotaFallback,
    };
  }
  const retCount = choice.returnedCount ?? 2;
  return {
    choice,
    title: `退 ${retCount} 猫 + 永开第 6 垫`,
    subtitle: `腾出 ${retCount} 格猫垫并本局永开第 6 垫`,
    badgeText,
    isFree,
    usesDailyQuotaFallback,
  };
}

export interface DeadEndModalLayout {
  card: RectBox;
  titleY: number;
  subtitleY: number;
  streakWarningRect: RectBox | null;
  choiceRects: RectBox[];
  emptyHintY: number | null;
  helpBtn: RectBox;
  retryBtn: RectBox;
}

/**
 * 自适应计算死局弹窗布局（支持 0 / 1 / 2 个复活按钮 + 可选连胜警示条 + 喊好友破局/重玩双底钮）。
 */
export function computeDeadEndModalLayout(
  windowWidth: number,
  windowHeight: number,
  topSafePx: number,
  choiceCount: number,
  hasStreakWarning = false
): DeadEndModalLayout {
  const count = Math.max(0, Math.min(2, Math.floor(choiceCount)));
  const cardW = Math.min(326, Math.max(272, windowWidth - 32));
  const headerH = 62;
  const streakH = hasStreakWarning ? 34 : 0;
  const contentTopGap = 8;
  const footerBtnH = 40;
  const bottomPad = 16;

  let cardH: number;
  let choiceRects: RectBox[] = [];
  let emptyHintY: number | null = null;
  let footerY: number;

  if (count > 0) {
    const choiceH = 52;
    const choiceGap = 9;
    const footerGap = 12;
    const choicesBlockH = count * choiceH + (count - 1) * choiceGap;
    cardH = headerH + streakH + contentTopGap + choicesBlockH + footerGap + footerBtnH + bottomPad;

    const cardX = (windowWidth - cardW) * 0.5;
    const cardY = Math.max(topSafePx + 8, (windowHeight - cardH) * 0.5);
    const streakWarningRect = hasStreakWarning
      ? { x: cardX + 18, y: cardY + headerH + 2, w: cardW - 36, h: 28 }
      : null;
    const firstChoiceY = cardY + headerH + streakH + contentTopGap;
    choiceRects = [];
    for (let i = 0; i < count; i++) {
      choiceRects.push({
        x: cardX + 18,
        y: firstChoiceY + i * (choiceH + choiceGap),
        w: cardW - 36,
        h: choiceH,
      });
    }
    footerY = firstChoiceY + choicesBlockH + footerGap;
    const innerW = cardW - 36;
    const btnGap = 8;
    const helpW = Math.round((innerW - btnGap) * 0.45);
    const retryW = innerW - btnGap - helpW;
    return {
      card: { x: cardX, y: cardY, w: cardW, h: cardH },
      titleY: cardY + 26,
      subtitleY: cardY + 48,
      streakWarningRect,
      choiceRects,
      emptyHintY: null,
      helpBtn: { x: cardX + 18, y: footerY, w: helpW, h: footerBtnH },
      retryBtn: { x: cardX + 18 + helpW + btnGap, y: footerY, w: retryW, h: footerBtnH },
    };
  }

  const emptyBlockH = 40;
  const footerGap = 10;
  cardH = headerH + streakH + contentTopGap + emptyBlockH + footerGap + footerBtnH + bottomPad;
  const cardX = (windowWidth - cardW) * 0.5;
  const cardY = Math.max(topSafePx + 8, (windowHeight - cardH) * 0.5);
  const streakWarningRect = hasStreakWarning
    ? { x: cardX + 18, y: cardY + headerH + 2, w: cardW - 36, h: 28 }
    : null;
  emptyHintY = cardY + headerH + streakH + contentTopGap + emptyBlockH * 0.5;
  footerY = cardY + headerH + streakH + contentTopGap + emptyBlockH + footerGap;
  const innerW = cardW - 36;
  const btnGap = 8;
  const helpW = Math.round((innerW - btnGap) * 0.45);
  const retryW = innerW - btnGap - helpW;

  return {
    card: { x: cardX, y: cardY, w: cardW, h: cardH },
    titleY: cardY + 26,
    subtitleY: cardY + 48,
    streakWarningRect,
    choiceRects: [],
    emptyHintY,
    helpBtn: { x: cardX + 18, y: footerY, w: helpW, h: footerBtnH },
    retryBtn: { x: cardX + 18 + helpW + btnGap, y: footerY, w: retryW, h: footerBtnH },
  };
}

export interface WechatPropDockLayout {
  dockY: number;
  dockH: number;
  reservedBottomPx: number;
  undoBtn: RectBox;
  evacuateBtn: RectBox;
  hintBtn: RectBox;
}

/**
 * 底部克制低对比 3 键道具轻胶囊布局（紧贴 bottomSafePx 上方，总占位 ~46px，保障 320x568 / 375x667 的 8x9 盘面格距）。
 */
export function computeWechatPropDockLayout(
  windowWidth: number,
  windowHeight: number,
  bottomSafePx: number
): WechatPropDockLayout {
  const compact = windowWidth < 360;
  const dockH = compact ? 36 : 38;
  const bottomPad = Math.max(6, bottomSafePx + 4);
  const dockY = windowHeight - bottomPad - dockH;
  const btnGap = compact ? 8 : 10;
  const btnW = Math.min(104, Math.floor((windowWidth - 28 - btnGap * 2) / 3));
  const totalW = btnW * 3 + btnGap * 2;
  const startX = Math.round((windowWidth - totalW) * 0.5);

  return {
    dockY,
    dockH,
    reservedBottomPx: dockH + bottomPad + 4,
    undoBtn: { x: startX, y: dockY, w: btnW, h: dockH },
    evacuateBtn: { x: startX + btnW + btnGap, y: dockY, w: btnW, h: dockH },
    hintBtn: { x: startX + (btnW + btnGap) * 2, y: dockY, w: btnW, h: dockH },
  };
}

/**
 * 终局弹窗延迟展示控制器（对齐 H5 下限：死局 >=260ms、胜利 >=420ms，并衔接实际收尾动画结束时刻）：
 * - 让最后一只猫飞入猫垫（~310ms）或封箱连消动画完整播放不被遮罩压暗或卡片遮挡；
 * - 切关/重玩/复活时立即清理状态，防止旧局延迟泄漏到新局。
 */
export class TerminalOverlayDelayController {
  private pending: {
    sessionId: number;
    kind: 'won' | 'lost';
    revealAtMs: number;
  } | null = null;

  schedule(
    kind: 'won' | 'lost',
    sessionId: number,
    nowMs: number,
    finishingAnimEndMs = 0
  ): void {
    const baseDelayMs =
      kind === 'won' ? VICTORY_MODAL_DELAY_MS : DEAD_END_MODAL_DELAY_MS;
    const maxDelayMs =
      kind === 'won' ? VICTORY_MODAL_MAX_DELAY_MS : DEAD_END_MODAL_MAX_DELAY_MS;
    const animTargetMs =
      finishingAnimEndMs > nowMs
        ? Math.min(nowMs + maxDelayMs, finishingAnimEndMs + TERMINAL_ANIM_SETTLE_PAD_MS)
        : 0;
    this.pending = {
      sessionId,
      kind,
      revealAtMs: Math.max(nowMs + baseDelayMs, animTargetMs),
    };
  }

  reset(): void {
    this.pending = null;
  }

  isOverlayVisible(sessionId: number, status: GameStatus, nowMs: number): boolean {
    if (status !== 'won' && status !== 'lost') {
      this.pending = null;
      return false;
    }
    if (
      this.pending &&
      this.pending.sessionId === sessionId &&
      this.pending.kind === status
    ) {
      return nowMs >= this.pending.revealAtMs;
    }
    // 兜底：若已处于终局状态但未登记延迟（或旧局遗留），直接展示避免卡死
    return true;
  }
}

export interface CompositeFrameLoopOptions {
  requestAnimationFrame: (cb: (time: number) => void) => number;
  cancelAnimationFrame: (id: number) => void;
  now: () => number;
  isHidden: () => boolean;
  onVisibilityChange: (cb: () => void) => () => void;
  onFrame: (nowMs: number, dtMs: number) => void;
  onResume?: () => void;
}

/**
 * 微信小游戏主合成渲染循环控制器：
 * - 切后台（wx.onHide）立即取消 RAF 调度并清零帧间隔，杜绝后台空转与耗电告警；
 * - 切回前台（wx.onShow）重置外层与棋盘渲染器帧时钟后再恢复渲染调度。
 */
export class CompositeFrameLoop {
  private readonly opts: CompositeFrameLoopOptions;
  private rafId = 0;
  private running = false;
  private lastFrameMs = 0;
  private unsubscribeVisibility: (() => void) | null = null;

  constructor(opts: CompositeFrameLoopOptions) {
    this.opts = opts;
  }

  private readonly handleVisibilityChange = (): void => {
    if (this.opts.isHidden()) {
      this.cancelPendingFrame();
      this.lastFrameMs = 0;
      return;
    }
    if (this.running) {
      this.lastFrameMs = 0;
      this.opts.onResume?.();
      this.scheduleNextFrame();
    }
  };

  private readonly tick = (): void => {
    this.rafId = 0;
    if (!this.running || this.opts.isHidden()) {
      this.lastFrameMs = 0;
      return;
    }
    const nowMs = this.opts.now();
    const dtMs =
      this.lastFrameMs > 0 ? Math.min(50, Math.max(0, nowMs - this.lastFrameMs)) : 0;
    this.lastFrameMs = nowMs;
    this.opts.onFrame(nowMs, dtMs);
    if (this.running && !this.opts.isHidden()) {
      this.scheduleNextFrame();
    }
  };

  private scheduleNextFrame(): void {
    if (this.rafId !== 0 || !this.running || this.opts.isHidden()) {
      return;
    }
    this.rafId = this.opts.requestAnimationFrame(this.tick);
  }

  private cancelPendingFrame(): void {
    if (this.rafId !== 0) {
      this.opts.cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameMs = 0;
    if (!this.unsubscribeVisibility) {
      this.unsubscribeVisibility = this.opts.onVisibilityChange(
        this.handleVisibilityChange
      );
    }
    if (!this.opts.isHidden()) {
      this.scheduleNextFrame();
    }
  }

  stop(): void {
    this.running = false;
    this.cancelPendingFrame();
    this.lastFrameMs = 0;
    if (this.unsubscribeVisibility) {
      this.unsubscribeVisibility();
      this.unsubscribeVisibility = null;
    }
  }

  isActive(): boolean {
    return this.running && this.rafId !== 0;
  }
}

export interface WechatHudLayout {
  bar: RectBox;
  titleClip: RectBox;
  titleTextX: number;
  titleFontPx: number;
  btnFontPx: number;
  muteBtn: RectBox;
  skinBtn: RectBox;
  modeBtn: RectBox;
  restartBtn: RectBox;
}

/**
 * 微信顶栏 HUD 响应式几何布局：
 * 在 320px~430px 竖屏及微信右上角胶囊安全区下方，确保左侧标题与 4 枚按钮（静音/容器/每日/重玩）绝不重叠、不溢出。
 */
export function computeWechatHudLayout(
  windowWidth: number,
  topSafePx: number,
  hudBarH = 44
): WechatHudLayout {
  const barX = 10;
  const barW = Math.max(280, windowWidth - 20);
  const compact = windowWidth < 360;
  const btnH = 28;
  const btnY = topSafePx + (hudBarH - btnH) * 0.5;
  const btnGap = compact ? 4 : 6;
  const textBtnW = compact ? 40 : 44;
  const muteBtnW = compact ? 34 : 36;
  const innerPadRight = compact ? 6 : 8;
  const innerPadLeft = compact ? 8 : 10;

  const rightEdge = barX + barW - innerPadRight;
  const restartX = rightEdge - textBtnW;
  const modeX = restartX - btnGap - textBtnW;
  const skinX = modeX - btnGap - textBtnW;
  const muteX = skinX - btnGap - muteBtnW;

  const titleTextX = barX + innerPadLeft;
  const titleRightGap = compact ? 6 : 8;
  const titleClipW = Math.max(64, muteX - titleRightGap - titleTextX);

  return {
    bar: { x: barX, y: topSafePx, w: barW, h: hudBarH },
    titleClip: { x: titleTextX - 2, y: topSafePx, w: titleClipW + 2, h: hudBarH },
    titleTextX,
    titleFontPx: compact ? 13 : 14,
    btnFontPx: compact ? 11 : 12,
    muteBtn: { x: muteX, y: btnY, w: muteBtnW, h: btnH },
    skinBtn: { x: skinX, y: btnY, w: textBtnW, h: btnH },
    modeBtn: { x: modeX, y: btnY, w: textBtnW, h: btnH },
    restartBtn: { x: restartX, y: btnY, w: textBtnW, h: btnH },
  };
}

export interface WechatShareContext {
  gameTitle: string;
  isDaily: boolean;
  levelNumber: number;
  completedMainCount: number;
  stationCode?: string;
  challengeToken?: string;
  previewCatId?: LoungeCatId;
  previewCatName?: string;
}

export interface ParsedWechatInboundQuery {
  challenge?: string;
  gift?: string;
  catId?: LoungeCatId;
}

/**
 * 解析微信启动 / 热切入 query（同时兼容直接参数 ?cat=xxx&gift=xxx 与太阳码 scene=c%3Dxxx）
 */
export function parseWechatInboundQuery(
  query?: Record<string, string> | null
): ParsedWechatInboundQuery {
  if (!query) return {};
  let rawCat = query.cat || query.c || '';
  let rawGift = query.gift || '';
  let rawChallenge = query.challenge || '';

  if (query.scene) {
    try {
      const decoded = decodeURIComponent(query.scene);
      const pairs = decoded.split('&');
      for (let i = 0; i < pairs.length; i++) {
        const eqIdx = pairs[i]!.indexOf('=');
        if (eqIdx <= 0) continue;
        const k = pairs[i]!.slice(0, eqIdx).trim();
        const v = pairs[i]!.slice(eqIdx + 1).trim();
        if ((k === 'cat' || k === 'c') && !rawCat) rawCat = v;
        if ((k === 'gift' || k === 'g') && !rawGift) rawGift = v;
        if (k === 'challenge' && !rawChallenge) rawChallenge = v;
      }
    } catch {
      // ignore malformed scene
    }
  }

  const catId = rawCat ? normalizeLoungeCatId(rawCat.trim()) : null;
  return {
    ...(rawChallenge.trim() ? { challenge: rawChallenge.trim() } : {}),
    ...(rawGift.trim() ? { gift: rawGift.trim() } : {}),
    ...(catId ? { catId } : {}),
  };
}

/**
 * 构建合规无诱导的微信自然转发文案（绝不绑定发奖、绝不含诱导分享措辞）。
 */
export function buildWechatSharePayload(
  ctx: WechatShareContext
): WxShareAppMessagePayload {
  if (ctx.previewCatId && ctx.previewCatName) {
    const parts = [`cat=${encodeURIComponent(ctx.previewCatId)}`];
    if (ctx.stationCode) {
      parts.push(`gift=${encodeURIComponent(ctx.stationCode)}`);
    }
    return {
      title: `${ctx.gameTitle} · 快来云撸这只软乎乎的「${ctx.previewCatName}」`,
      query: parts.join('&'),
    };
  }

  const query = ctx.challengeToken
    ? `challenge=${encodeURIComponent(ctx.challengeToken)}`
    : ctx.stationCode
      ? `gift=${encodeURIComponent(ctx.stationCode)}`
      : undefined;

  if (ctx.isDaily) {
    return {
      title: `${ctx.gameTitle} · 今日残局，试试按序把小猫装进纸箱`,
      ...(query ? { query } : {}),
    };
  }
  if (ctx.completedMainCount > 0) {
    return {
      title: `${ctx.gameTitle} · 已打包 ${ctx.completedMainCount} 关，单手点一点把小猫装进纸箱`,
      ...(query ? { query } : {}),
    };
  }
  return {
    title: `${ctx.gameTitle} · 单手轻点解谜，把满地小猫按序装进纸箱`,
    ...(query ? { query } : {}),
  };
}
