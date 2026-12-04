import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = 'test-results/screenshots';

type SolverMoveDto =
  | { type: 'box'; candidateIndex: number; boxId: string }
  | { type: 'cat'; catId: string };

interface AppBridge {
  getState(): {
    levelId: string;
    levelNumber: number;
    cols: number;
    rows: number;
    status: 'playing' | 'won' | 'lost';
    maxDocks: 2 | 3;
    revivesUsed: number;
    docks: Array<{ id: string; color: string; capacity: number; filled: number }>;
    candidates: Array<{ id: string; color: string; capacity: number }>;
    reserve: Array<{ id: string; color: string; capacity: number }>;
    cats: Array<{
      id: string;
      color: string;
      timid?: boolean;
    }>;
  };
  getTutorialTarget(): {
    moveType: 'box' | 'cat';
    candidateIndex?: number;
    boxId?: string;
    catId?: string;
    badgeText?: string;
  } | null;
  getLayout(): {
    height: number;
    docksRect: { y: number; h: number };
    boardRect: { y: number; h: number };
    reserveBtnRect: { x: number; y: number; w: number; h: number } | null;
  } | null;
  getContainerSkin(): string;
  getCompletedLevelIds(): string[];
  getWinningMoves(): SolverMoveDto[];
  loadMainLevel(levelNumber: number): void;
  startChallenge(token: string): { ok: boolean };
  getCheckInStatus(): {
    claimedDays: number[];
    nextDay: number | null;
    canClaimToday: boolean;
  };
  getWinStreak(): number;
  getFishTreats(): number;
  getCatHeartStatus(catId: string): {
    current: number;
    required: number;
    maxed: boolean;
  };
  getCatClientCenter(catId: string): { x: number; y: number } | null;
  getCandidateClientCenter(candidateIndex: number): { x: number; y: number } | null;
  openHomeHub(catId?: string): void;
  closeHomeHub(): void;
  isHomeHubOpen(): boolean;
  getLoungeSnapshot(): {
    catId: string;
    bliss01: number;
    gagActive: boolean;
  };
  getPetSnapshot(): {
    catId: string;
    bliss01: number;
    melt01: number;
    earPress01: number;
    rumpLiftPx: number;
    tailAlert01: number;
    nuzzleActive: boolean;
    climaxActive: boolean;
    climaxCount: number;
    bodyAspectRatio: number;
    isStroking: boolean;
    usingPainterlyArt?: boolean;
  };
  getPetStrokeZoneClient(): {
    headX: number;
    spineY: number;
    rumpX: number;
    centerY: number;
  };
  selectLoungeCat(catId: string): void;
  getLastReceiptModel(): {
    confession?: { kind: string; headline: string; catReply: string } | null;
    featuredCatId?: string;
    blameNoteCleared?: boolean;
  } | null;
}

async function playWinningSequence(page: import('@playwright/test').Page): Promise<void> {
  const moves = await page.evaluate(() => {
    const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
    return app.getWinningMoves();
  });
  expect(moves.length).toBeGreaterThan(0);

  for (const mv of moves) {
    const pt = await page.evaluate((m) => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      if (m.type === 'box') {
        return app.getCandidateClientCenter(m.candidateIndex);
      }
      return app.getCatClientCenter(m.catId);
    }, mv);
    expect(pt).not.toBeNull();
    await page.mouse.click(pt!.x, pt!.y);
    await page.waitForTimeout(45);
  }
}

test.describe('《猫猫钻纸箱》2.0 全链路 E2E 与视觉回归验证', () => {
  test('Lv.1 选箱+钻箱极简引导 → 通关面单 → Lv.2 死局免费退回与扩第3台 → 容器/残局/胆小猫/撸猫室/签到', async ({
    page,
  }) => {
    test.setTimeout(90000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    // 1. 校验 375x667 视口自适应、dpr=2 物理缩放与零 Emoji 硬性规范
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');

    const canvas = page.locator('#game-canvas');
    await expect(canvas).toBeVisible();

    const initialAudit = await page.evaluate(() => {
      const c = document.getElementById('game-canvas') as HTMLCanvasElement;
      const rect = c.getBoundingClientRect();
      const ctx = c.getContext('2d')!;
      const sample = ctx.getImageData(
        Math.floor(c.width * 0.2),
        Math.floor(c.height * 0.2),
        80,
        80
      ).data;
      let nonTransparentPixels = 0;
      for (let i = 0; i < sample.length; i += 16) {
        if (sample[i + 3]! > 0) nonTransparentPixels += 1;
      }
      const emojiRegex = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
      const hasEmojiInDom = emojiRegex.test(document.body.innerText);
      const svgCount = document.querySelectorAll('header button svg').length;
      const hudBtnCount = document.querySelectorAll('header button').length;
      const propBtns = Array.from(document.querySelectorAll('#prop-dock button'));
      const propBtnIds = propBtns.map((b) => b.id);
      const undoRect = propBtns[0]?.getBoundingClientRect();
      const hintRect = propBtns[1]?.getBoundingClientRect();
      const propDockSymmetric =
        Boolean(undoRect && hintRect) &&
        Math.abs(undoRect!.width - hintRect!.width) <= 1 &&
        undoRect!.right + 8 <= hintRect!.left &&
        Math.abs(undoRect!.left - (window.innerWidth - hintRect!.right)) <= 1.5;
      const fishPillSvgCount = document.querySelectorAll('#hud-fish-pill svg').length;

      return {
        ratio: c.width / rect.width,
        nonTransparentPixels,
        hasEmojiInDom,
        svgCount,
        hudBtnCount,
        propBtnCount: propBtns.length,
        propBtnIds,
        propDockSymmetric,
        fishPillSvgCount,
        bodyFitsViewport:
          document.documentElement.scrollHeight <= window.innerHeight + 1 &&
          document.documentElement.scrollWidth <= window.innerWidth + 1,
      };
    });

    expect(initialAudit.ratio).toBeCloseTo(2, 1);
    expect(initialAudit.nonTransparentPixels).toBeGreaterThan(50);
    expect(initialAudit.hasEmojiInDom).toBe(false);
    expect(initialAudit.hudBtnCount).toBe(3);
    expect(initialAudit.svgCount).toBe(3);
    expect(initialAudit.propBtnCount).toBe(2);
    expect(initialAudit.propBtnIds).toEqual(['btn-prop-undo', 'btn-replay-guide']);
    expect(initialAudit.propDockSymmetric).toBe(true);
    expect(initialAudit.fishPillSvgCount).toBe(1);
    expect(initialAudit.bodyFitsViewport).toBe(true);
    await expect(page.locator('#btn-prop-rewind-box')).toHaveCount(0);
    await expect(page.locator('#prop-undo-badge')).toHaveText('免1');
    await expect(page.locator('#hud-hint-badge')).toHaveText('×1');
    await expect(page.locator('#hud-fish-pill')).toBeVisible();
    await expect(page.locator('#hud-fish-count')).toHaveText('×1');

    // 切换至 390x844 采集首玩肉垫引导截图（第 1 步：点顶部纸箱上打包台）
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(280);

    const guideStep1 = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(guideStep1).not.toBeNull();
    expect(guideStep1?.moveType).toBe('box');

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01-lv1-onboarding-box-guide.png`,
    });

    // 点按指引的顶部纸箱 -> 指引切至第 2 步：点橘猫钻箱
    const boxPt = await page.evaluate((idx) => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getCandidateClientCenter(idx);
    }, guideStep1!.candidateIndex!);
    expect(boxPt).not.toBeNull();
    await page.mouse.click(boxPt!.x, boxPt!.y);
    await page.waitForTimeout(260);

    const guideStep2 = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(guideStep2).not.toBeNull();
    expect(guideStep2?.moveType).toBe('cat');

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01b-lv1-onboarding-cat-guide.png`,
    });

    // 点按第 1 只橘猫 -> 推进至第 3 拍「装满自动发货」并抓拍
    const step2Pt = await page.evaluate((id) => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getCatClientCenter(id);
    }, guideStep2!.catId!);
    expect(step2Pt).not.toBeNull();
    await page.mouse.click(step2Pt!.x, step2Pt!.y);
    await page.waitForTimeout(260);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01c-lv1-onboarding-seal-guide.png`,
    });

    // 完成 Lv.1 剩余步数
    await playWinningSequence(page);

    const victoryDialog = page.locator('#victory-dialog');
    await expect(victoryDialog).toBeVisible({ timeout: 5000 });
    await expect(page.locator('#victory-fish-count')).toContainText('+');
    await expect(page.locator('#victory-chest-bar')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(victoryDialog).toBeVisible();
    await page.waitForTimeout(320);

    const victoryHasEmoji = await page.evaluate(() => {
      const emojiRegex = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
      return emojiRegex.test(document.getElementById('victory-dialog')!.innerText);
    });
    expect(victoryHasEmoji).toBe(false);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02a-lv1-victory-clean.png`,
    });

    // 点击「晒面单」展开独立高清面单弹窗
    await page.locator('#btn-open-receipt-preview').click();
    const receiptDialog = page.locator('#receipt-preview-dialog');
    await expect(receiptDialog).toBeVisible();
    await expect(victoryDialog).toBeHidden();

    const receiptStats = await page.evaluate(async () => {
      const img = document.getElementById('receipt-poster-img') as HTMLImageElement;
      if (!img.complete) {
        await new Promise<void>((res) => {
          img.onload = () => res();
        });
      }
      const emojiRegex = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
      return {
        srcPrefix: img.src.slice(0, 22),
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        hasEmoji: emojiRegex.test(document.getElementById('receipt-preview-dialog')!.innerText),
      };
    });
    expect(receiptStats.srcPrefix).toBe('data:image/png;base64,');
    expect(receiptStats.naturalWidth).toBe(720);
    expect(receiptStats.naturalHeight).toBe(960);
    expect(receiptStats.hasEmoji).toBe(false);

    await page.locator('#btn-victory-challenge').click();
    await expect(page.locator('#victory-share-toast')).toBeVisible();
    await page.waitForTimeout(320);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02-lv1-victory-receipt.png`,
    });

    await page.locator('#receipt-preview-dialog .icon-close-btn').click();
    await expect(receiptDialog).toBeHidden();
    await expect(victoryDialog).toBeVisible();

    const settledReward = await page.locator('#victory-fish-count').innerText();
    await page.reload();
    await expect(victoryDialog).toBeVisible();
    await expect(page.locator('#victory-fish-count')).toHaveText(settledReward);

    // 进入 Lv.2（经典 2 打包台发现关）
    await page.locator('#btn-next-level').click();
    await expect(victoryDialog).toBeHidden();
    await expect(page.locator('#hud-level-title')).toHaveText('Lv.2');
    await expect(page.locator('#hud-fish-count')).toHaveText('×2');
    await expect(page.locator('#hud-hint-badge')).toHaveText('×1');
    const hudFits390 = await page.evaluate(() => {
      const left = document.querySelector('.hud-left')!.getBoundingClientRect();
      const plaque = document.querySelector('.hud-level-plaque')!.getBoundingClientRect();
      const right = document.querySelector('.hud-actions')!.getBoundingClientRect();
      return (
        left.left >= 0 &&
        right.right <= window.innerWidth + 0.5 &&
        left.right + 3 <= plaque.left &&
        plaque.right + 3 <= right.left
      );
    });
    expect(hudFits390).toBe(true);

    // 点击提示 -> 仅给 1 步指引，走完该步后清零（并抓拍手动提示高质感效果与 Lv.2 二段「只剩 1 个空位」）
    await page.locator('#btn-replay-guide').click();
    await page.waitForTimeout(160);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02b-lv2-manual-hint.png`,
    });
    const lv2Hint = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(lv2Hint).not.toBeNull();
    const lv2HintPt = await page.evaluate((h) => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      if (h.moveType === 'box' && typeof h.candidateIndex === 'number') {
        return app.getCandidateClientCenter(h.candidateIndex);
      }
      if (h.moveType === 'cat' && h.catId) {
        return app.getCatClientCenter(h.catId);
      }
      return null;
    }, lv2Hint!);
    expect(lv2HintPt).not.toBeNull();
    await page.mouse.click(lv2HintPt!.x, lv2HintPt!.y);
    await page.waitForTimeout(180);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02c-lv2-last-slot-hint.png`,
    });
    const afterHint = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(afterHint).toBeNull();

    // 验证对局刷新持久化：刷新后经主页直接回到刚才走完 1 步的 Lv.2 残局
    await page.reload();
    await expect(page.locator('#home-hub-view')).toBeVisible({ timeout: 5000 });
    await page.locator('#btn-hub-play').click();
    await expect(page.locator('#home-hub-view')).toBeHidden();
    const restoredLv2 = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getState().levelId;
    });
    expect(restoredLv2).toBe('lv-02');

    // =========================================================================
    // 阶段 B：切至加急关 Lv.4 -> 故意开错双箱触发死局 -> 验证免费「退回选箱前」与「加开第 3 打包台」
    // =========================================================================
    await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      app.loadMainLevel(4);
    });
    await expect(page.locator('#hud-level-title')).toHaveText('Lv.4');
    await expect(page.locator('#hud-crux-badge')).toBeVisible();
    const reserveButtonCenter = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      const button = app.getLayout()?.reserveBtnRect;
      if (!button) return null;
      const bounds = document.getElementById('game-canvas')!.getBoundingClientRect();
      return { x: bounds.left + button.x + button.w * 0.5, y: bounds.top + button.y + button.h * 0.5 };
    });
    expect(reserveButtonCenter).not.toBeNull();
    await page.mouse.click(reserveButtonCenter!.x, reserveButtonCenter!.y);
    await page.waitForTimeout(260);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/03a-lv4-reserve-queue.png` });
    await page.mouse.click(reserveButtonCenter!.x, reserveButtonCenter!.y);

    const triggerDeadEndOnCurrentLevel = async (): Promise<void> => {
      for (let step = 0; step < 30; step++) {
        const info = await page.evaluate(() => {
          const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
          const st = app.getState();
          if (st.status !== 'playing') return { done: true, clickPt: null as { x: number; y: number } | null };
          if (st.docks.length < st.maxDocks && st.candidates.length > 0) {
            return {
              done: false,
              clickPt: app.getCandidateClientCenter(st.candidates.length - 1),
            };
          }
          for (const c of st.cats) {
            const pt = app.getCatClientCenter(c.id);
            if (pt) return { done: false, clickPt: pt };
          }
          return { done: true, clickPt: null };
        });
        if (info.done || !info.clickPt) break;

        // 尝试点击可交互对象直到状态推进
        const prevSig = await page.evaluate(() => {
          const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
          const st = app.getState();
          return `${st.status}|${st.docks.length}|${st.cats.length}|${st.candidates.length}`;
        });
        await page.mouse.click(info.clickPt.x, info.clickPt.y);
        await page.waitForTimeout(45);
        const nowSig = await page.evaluate(() => {
          const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
          const st = app.getState();
          return `${st.status}|${st.docks.length}|${st.cats.length}|${st.candidates.length}`;
        });
        if (nowSig === prevSig) {
          // 尝试盘面其他猫
          const otherPts = await page.evaluate(() => {
            const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
            const st = app.getState();
            return st.cats
              .map((c) => app.getCatClientCenter(c.id))
              .filter((p): p is { x: number; y: number } => p !== null);
          });
          let moved = false;
          for (const pt of otherPts) {
            await page.mouse.click(pt.x, pt.y);
            await page.waitForTimeout(30);
            const sig2 = await page.evaluate(() => {
              const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
              const st = app.getState();
              return `${st.status}|${st.docks.length}|${st.cats.length}|${st.candidates.length}`;
            });
            if (sig2 !== prevSig) {
              moved = true;
              break;
            }
          }
          if (!moved) break;
        }
      }
    };

    await triggerDeadEndOnCurrentLevel();
    const deadendDialog = page.locator('#deadend-dialog');
    await expect(deadendDialog).toBeVisible({ timeout: 5000 });
    await expect(deadendDialog).toContainText('退回选箱前');
    await expect(deadendDialog).toContainText('免费');
    await expect(deadendDialog).toContainText('加开第 3 打包台');
    await expect(deadendDialog).toContainText('限免');
    await page.waitForTimeout(260);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/03-deadend-revive-modal.png`,
    });

    await deadendDialog.getByRole('button', { name: /退回选箱前/ }).click();
    await expect(deadendDialog).toBeHidden();
    const postRewindStatus = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getState().status;
    });
    expect(postRewindStatus).toBe('playing');

    await triggerDeadEndOnCurrentLevel();
    await expect(deadendDialog).toBeVisible({ timeout: 5000 });
    await expect(deadendDialog).toContainText('1鱼干');
    await expect(page.locator('#ad-dialog')).toHaveCount(0);
    await page.locator('[data-revive-type="expand_dock"]').click();
    await expect(deadendDialog).toBeHidden();

    const postReviveInfo = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      const st = app.getState();
      return {
        status: st.status,
        maxDocks: st.maxDocks,
        solvableMovesCount: app.getWinningMoves().length,
      };
    });
    expect(postReviveInfo.status).toBe('playing');
    expect(postReviveInfo.maxDocks).toBe(3);
    expect(postReviveInfo.solvableMovesCount).toBeGreaterThan(0);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/05-post-revive-third-dock.png`,
    });

    // =========================================================================
    // 阶段 C：主页 → 奇葩容器换装 → 每日残局（768x1024）→ 档案 → 选关 → Lv.21 胆小闪电猫
    // =========================================================================
    await page.locator('#btn-restart').click();
    await expect(page.locator('#hud-confirm-toast')).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-open-lounge').click();
    await expect(page.locator('#home-hub-view')).toBeVisible();
    await expect(page.locator('.hub-title')).toHaveText('猫猫钻纸箱');
    await page.waitForTimeout(260);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/11-home-hub-lounge-orange.png`,
    });

    await page.locator('#btn-hub-containers').click();
    const containersDialog = page.locator('#containers-dialog');
    await expect(containersDialog).toBeVisible();
    await page.waitForTimeout(240);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06a-container-wardrobe-svgs.png`,
    });

    await page.locator('[data-skin-id="torn_shoebox"]').click();
    await expect(containersDialog).toBeHidden();

    await page.locator('#btn-hub-play').click();
    await expect(page.locator('#home-hub-view')).toBeHidden();
    await page.waitForTimeout(140);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06-bizarre-container-shoebox.png`,
    });

    // 每日残局 + 大屏 768x1024 呼吸区间距断言
    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-daily').click();
    await expect(page.locator('#hub-inline-toast')).toHaveText('通第 5 关解锁今日残局');
    await expect(page.locator('#home-hub-view')).toBeVisible();
    await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      app.startChallenge('D20261130-play');
    });
    await expect(page.locator('#hud-mode-badge')).toHaveText('残局');
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(180);

    const midGapPx = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      const l = app.getLayout();
      if (!l) return 999;
      return l.boardRect.y - (l.docksRect.y + l.docksRect.h);
    });
    expect(midGapPx).toBeGreaterThanOrEqual(20);
    expect(midGapPx).toBeLessThanOrEqual(42);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/07-daily-endgame-20.png`,
    });

    // 驿站档案 + 线性选关
    await page.setViewportSize({ width: 430, height: 932 });
    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-archive').click();
    await expect(page.locator('#telemetry-dialog')).toBeVisible();
    await expect(page.locator('#stat-cleared-count')).toHaveText('1/60');
    await page.waitForTimeout(240);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/08-player-stats-panel.png`,
    });
    await page.locator('#telemetry-dialog .icon-close-btn').click();

    await page.locator('#btn-hub-levels').click();
    await page.locator('[data-chapter-id="1"]').click();
    await expect(page.locator('[data-level-num="2"]')).toBeEnabled();
    await expect(page.locator('[data-level-num="7"]')).toBeDisabled();
    await page.locator('#levels-dialog .icon-close-btn').click();

    // Lv.21 胆小闪电猫首遇（静态警戒格 + 轻提示）
    await page.locator('#btn-hub-play').click();
    await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      app.loadMainLevel(21);
    });
    await page.waitForTimeout(180);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/15-lv21-timid-cat.png`,
    });

    // =========================================================================
    // 阶段 D：独立撸猫室 + 7 日签到 + 拍立得 + 375x667 终盘抽检
    // =========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-checkin').click();
    await expect(page.locator('#checkin-dialog')).toBeVisible();
    await page.locator('#btn-claim-checkin').click();
    await expect(page.locator('#checkin-toast')).toBeVisible();
    await page.waitForTimeout(220);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/22-checkin-7day-modal.png`,
    });
    await page.locator('#checkin-dialog .icon-close-btn').click();

    await page.locator('#btn-hub-cats').click();
    await expect(page.locator('#pet-room-view')).toBeVisible();
    await page.waitForTimeout(220);
    await page.locator('#pet-cat-rail [data-lounge-cat-id="calico_cat"]').click();
    await expect(page.locator('#pet-room-name')).toHaveText('三花');
    await page.locator('#btn-pet-treat').click();
    await page.waitForTimeout(180);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/18-pet-room-calico-fed.png`,
    });
    await page.locator('#btn-pet-back').click();

    // 375x667 紧凑视口抽检 Lv.2 / Lv.30 / Lv.60
    await page.locator('#btn-hub-play').click();
    await page.setViewportSize({ width: 375, height: 667 });
    for (const [lvNum, filename] of [
      [2, '24a-lv2-compact-375x667.png'],
      [30, '24b-lv30-compact-375x667.png'],
      [60, '24-lv60-compact-375x667.png'],
    ] as const) {
      await page.evaluate((num) => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        app.loadMainLevel(num);
      }, lvNum);
      await page.waitForTimeout(220);
      const hudFits375 = await page.evaluate(() => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        const left = document.querySelector('.hud-left')!.getBoundingClientRect();
        const plaque = document.querySelector('.hud-level-plaque')!.getBoundingClientRect();
        const right = document.querySelector('.hud-actions')!.getBoundingClientRect();
        const fishText = document.getElementById('hud-fish-count')!.textContent;
        return (
          fishText === `×${app.getFishTreats()}` &&
          left.left >= 0 &&
          right.right <= window.innerWidth + 0.5 &&
          left.right + 2 <= plaque.left &&
          plaque.right + 2 <= right.left
        );
      });
      expect(hudFits375).toBe(true);
      await page.screenshot({
        path: `${SCREENSHOT_DIR}/${filename}`,
      });
    }

    await page.setViewportSize({ width: 320, height: 568 });
    const compactLv60Fits = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      const layout = app.getLayout();
      const left = document.querySelector('.hud-left')!.getBoundingClientRect();
      const plaque = document.querySelector('.hud-level-plaque')!.getBoundingClientRect();
      const right = document.querySelector('.hud-actions')!.getBoundingClientRect();
      const undoBtn = document.getElementById('btn-prop-undo')!.getBoundingClientRect();
      const hintBtn = document.getElementById('btn-replay-guide')!.getBoundingClientRect();
      const undoBadge = document.getElementById('prop-undo-badge')!.getBoundingClientRect();
      const hintBadge = document.getElementById('hud-hint-badge')!.getBoundingClientRect();
      return (
        layout !== null &&
        layout.boardRect.y + layout.boardRect.h <= layout.height &&
        left.left >= 0 &&
        right.right <= window.innerWidth + 0.5 &&
        left.right + 2 <= plaque.left &&
        plaque.right + 2 <= right.left &&
        undoBtn.left >= 8 &&
        hintBtn.right <= window.innerWidth - 8 &&
        undoBtn.right + 8 <= hintBtn.left &&
        undoBadge.right <= window.innerWidth - 2 &&
        hintBadge.right <= window.innerWidth - 2
      );
    });
    expect(compactLv60Fits).toBe(true);
    await page.waitForTimeout(240);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/25-lv60-compact-320x568.png` });

    // 老玩家刷新直入主页
    await page.reload();
    await expect(page.locator('#home-hub-view')).toBeVisible({ timeout: 5000 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('Lv.2 免费撤回耗尽后消耗 1 小鱼干撤回：顶栏余额 ×1 变 ×0 且间隙气泡零叠字', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      app.loadMainLevel(2);
    });

    await expect(page.locator('#hud-level-title')).toHaveText('Lv.2');
    await expect(page.locator('#hud-fish-count')).toHaveText('×1');
    await expect(page.locator('#hud-fish-pill')).not.toHaveClass(/empty/);

    const clickCandidate = async (idx: number) => {
      const pt = await page.evaluate((i) => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        return app.getCandidateClientCenter(i);
      }, idx);
      expect(pt).not.toBeNull();
      await page.mouse.click(pt!.x, pt!.y);
      await page.waitForTimeout(60);
    };

    await expect(page.locator('#prop-undo-badge')).toHaveText('免1');

    await clickCandidate(0);
    await page.locator('#btn-prop-undo').click();
    await page.waitForTimeout(60);

    await clickCandidate(0);
    await expect(page.locator('#prop-undo-badge')).toHaveText('1鱼干');
    await expect(page.locator('#hud-fish-count')).toHaveText('×1');

    await page.locator('#btn-prop-undo').click();
    await page.waitForTimeout(120);

    await expect(page.locator('#hud-fish-count')).toHaveText('×0');
    await expect(page.locator('#hud-fish-pill')).toHaveClass(/empty/);

    await clickCandidate(1);
    await expect(page.locator('#prop-undo-badge')).toHaveText('鱼干不足');
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/08e-undo-spent-1-fish.png`,
    });
  });
});
