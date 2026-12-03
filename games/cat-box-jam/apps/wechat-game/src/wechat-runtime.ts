import {
  applyVerifiedExpandDockRevive,
  encodeChallengeToken,
  getAvailableReviveOptions,
  normalizeLoungeCatId,
  parseChallengeToken,
  PROP_FISH_COST,
  type GameStatus,
  type LoungeCatId,
} from '@cat-box-jam/core';
import type { ExecutableReviveChoice, GameSessionController } from '@cat-box-jam/session';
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
  usesFish: boolean;
}

export function resolveWechatExecutableReviveChoices(
  session: GameSessionController,
  hasRewardedAdUnit: boolean
): ExecutableReviveChoice[] {
  const base = session.getExecutableReviveOptions();
  if (base.length > 0) {
    return base;
  }
  const st = session.getState();
  if (
    st.status !== 'lost' ||
    hasRewardedAdUnit ||
    session.getDailyReviveQuotaRemaining() > 0 ||
    session.getFishTreats() < PROP_FISH_COST
  ) {
    return base;
  }
  const expandOpt = getAvailableReviveOptions(st).find((o) => o.type === 'expand_dock');
  if (!expandOpt || !applyVerifiedExpandDockRevive(st).changed) {
    return base;
  }
  return [
    {
      ...expandOpt,
      directFree: true,
      directBadgeText: `${PROP_FISH_COST}鱼干`,
      usesFish: true,
    },
  ];
}

export function filterWechatReviveChoices(
  choices: readonly ExecutableReviveChoice[],
  hasRewardedAdUnit: boolean,
  dailyQuotaRemaining = 0,
  fishTreats = 0
): ExecutableReviveChoice[] {
  return choices
    .filter(
      (choice) =>
        choice.isFreeOnce ||
        Boolean(choice.usesFish) ||
        hasRewardedAdUnit ||
        dailyQuotaRemaining > 0 ||
        fishTreats >= PROP_FISH_COST
    )
    .slice(0, 2);
}

export function formatWechatReviveChoice(
  choice: ExecutableReviveChoice,
  hasRewardedAdUnit = true,
  dailyQuotaRemaining = 0,
  fishTreats = 0
): WechatReviveButtonViewModel {
  const isFreeOnce = Boolean(choice.isFreeOnce);
  const usesDailyQuotaFallback =
    !isFreeOnce && !hasRewardedAdUnit && dailyQuotaRemaining > 0 && !choice.usesFish;
  const usesFish =
    !isFreeOnce &&
    !hasRewardedAdUnit &&
    !usesDailyQuotaFallback &&
    (Boolean(choice.usesFish) || fishTreats >= PROP_FISH_COST);
  const isFree = isFreeOnce || usesDailyQuotaFallback;
  const badgeText = isFreeOnce
    ? '限免'
    : usesDailyQuotaFallback
      ? `免费 ${Math.max(1, dailyQuotaRemaining)}`
      : usesFish
        ? `${PROP_FISH_COST}鱼干`
        : '看视频';
  return {
    choice,
    title: '加开第 3 打包台',
    subtitle: '本关多 1 个放箱位，立刻盘活',
    badgeText,
    isFree,
    usesDailyQuotaFallback,
    usesFish,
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
  rewindBoxBtn: RectBox;
  hintBtn: RectBox;
}

/**
 * 底部克制低对比 3 键道具轻胶囊布局（紧贴 bottomSafePx 上方，总占位 ~46px，保障 320x568 / 375x667 盘面格距）。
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
    rewindBoxBtn: { x: startX + btnW + btnGap, y: dockY, w: btnW, h: dockH },
    hintBtn: { x: startX + (btnW + btnGap) * 2, y: dockY, w: btnW, h: dockH },
  };
}

/**
 * 终局弹窗延迟展示控制器（对齐 H5 下限：死局 >=260ms、胜利 >=1300ms，并衔接实际收尾动画结束时刻）：
 * - 让最后一只猫钻箱与封箱飞离动画完整播放不被遮罩压暗或卡片遮挡；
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

export interface WechatShareContext {
  gameTitle: string;
  isDaily: boolean;
  levelNumber: number;
  completedMainCount: number;
  challengeToken?: string;
  previewCatId?: LoungeCatId;
  previewCatName?: string;
}

export interface ParsedWechatInboundQuery {
  challenge?: string;
  catId?: LoungeCatId;
}

/**
 * 解析微信启动 / 热切入 query（同时兼容直接参数 ?cat=xxx&challenge=xxx 与太阳码 scene=c%3Dxxx）
 */
export function parseWechatInboundQuery(
  query?: Record<string, string> | null
): ParsedWechatInboundQuery {
  if (!query) return {};
  let rawCat = query.cat || query.c || '';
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
        if (k === 'challenge' && !rawChallenge) rawChallenge = v;
      }
    } catch {
      // ignore malformed scene
    }
  }

  const catId = rawCat ? normalizeLoungeCatId(rawCat.trim()) : null;
  return {
    ...(rawChallenge.trim() ? { challenge: rawChallenge.trim() } : {}),
    ...(catId ? { catId } : {}),
  };
}

export function getWechatInboundQuerySignature(
  parsed: ParsedWechatInboundQuery
): string | null {
  const cat = parsed.catId ?? '';
  const rawChallenge = parsed.challenge?.trim() ?? '';
  const canonicalPayload = rawChallenge ? parseChallengeToken(rawChallenge) : null;
  const challenge = canonicalPayload
    ? encodeChallengeToken(canonicalPayload)
    : rawChallenge;
  if (!cat && !challenge) return null;
  return `cat=${cat}&challenge=${challenge}`;
}

export class InboundQueryTracker {
  private consumedSignature: string | null = null;

  consume(query?: Record<string, string> | null): ParsedWechatInboundQuery | null {
    const parsed = parseWechatInboundQuery(query);
    const signature = getWechatInboundQuerySignature(parsed);
    if (!signature || signature === this.consumedSignature) {
      return null;
    }
    this.consumedSignature = signature;
    return parsed;
  }

  getConsumedSignature(): string | null {
    return this.consumedSignature;
  }
}

/**
 * 构建合规无诱导的微信自然转发文案（绝不绑定发奖、绝不含诱导分享措辞）。
 */
export function buildWechatSharePayload(
  ctx: WechatShareContext
): WxShareAppMessagePayload {
  if (ctx.previewCatId && ctx.previewCatName) {
    return {
      title: `${ctx.gameTitle} · 看看我养的「${ctx.previewCatName}」`,
      query: `cat=${encodeURIComponent(ctx.previewCatId)}`,
    };
  }

  const query = ctx.challengeToken
    ? `challenge=${encodeURIComponent(ctx.challengeToken)}`
    : undefined;

  if (ctx.isDaily) {
    return {
      title: `${ctx.gameTitle} · 今日残局，试试按序把小猫装进纸箱`,
      ...(query ? { query } : {}),
    };
  }
  if (ctx.completedMainCount > 0) {
    return {
      title: `${ctx.gameTitle} · 已通 ${ctx.completedMainCount} 关，一起把小猫装进纸箱`,
      ...(query ? { query } : {}),
    };
  }
  return {
    title: `${ctx.gameTitle} · 单手点一点，把满地小猫按序装进纸箱`,
    ...(query ? { query } : {}),
  };
}
