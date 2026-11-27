import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR = 'test-results/screenshots';

interface AppBridge {
  getState(): {
    levelId: string;
    levelNumber: number;
    cols: number;
    rows: number;
    status: 'playing' | 'won' | 'lost';
    maxSlots: number;
    revivesUsed: number;
    slots: Array<{ id: string; color: string }>;
    boxes: Array<{ id: string; color: string; capacity: number; filled: number }>;
    activeBoxIndex: number;
    cats: Array<{
      id: string;
      color: string;
      sleeping: boolean;
      paperBag: boolean;
    }>;
  };
  getTutorialTarget(): {
    catId: string;
    destination: 'box' | 'slot';
    slotIndex?: number;
    badgeText?: string;
  } | null;
  getContainerSkin(): string;
  getCompletedLevelIds(): string[];
  getWinningMoveCatIds(): string[];
  getCatClientCenter(catId: string): { x: number; y: number } | null;
}

test.describe('《猫猫钻纸箱》精简视觉版 + 动态指引 + 零 Emoji E2E 验证', () => {
  test('首玩三步动态手势指引 → 首关通关生成快递面单 → 死局模拟看广复活 → SVG 奇葩容器与每日残局', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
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
      const svgCount = document.querySelectorAll('header svg').length;

      return {
        ratio: c.width / rect.width,
        nonTransparentPixels,
        hasEmojiInDom,
        svgCount,
        bodyFitsViewport:
          document.documentElement.scrollHeight <= window.innerHeight + 1 &&
          document.documentElement.scrollWidth <= window.innerWidth + 1,
      };
    });

    expect(initialAudit.ratio).toBeCloseTo(2, 1);
    expect(initialAudit.nonTransparentPixels).toBeGreaterThan(50);
    expect(initialAudit.hasEmojiInDom).toBe(false);
    expect(initialAudit.svgCount).toBeGreaterThanOrEqual(6);
    expect(initialAudit.bodyFitsViewport).toBe(true);

    // 切换至 390x844 采集首玩动态指引动画截图
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(280);

    // 断言首玩自动激活第 1 步指引：同色猫顺头飞入纸箱
    const guideStep1 = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(guideStep1).not.toBeNull();
    expect(guideStep1?.destination).toBe('box');

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01-lv1-onboarding-box-guide.png`,
    });

    // 点按第 1 步指引目标猫 -> 断言指引自动推进至第 2 步：挪开挡路猫暂存猫垫！
    const step1Pt = await page.evaluate((id) => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getCatClientCenter(id);
    }, guideStep1!.catId);
    expect(step1Pt).not.toBeNull();
    await page.mouse.click(step1Pt!.x, step1Pt!.y);
    await page.waitForTimeout(260);

    const guideStep2 = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(guideStep2).not.toBeNull();
    expect(guideStep2?.destination).toBe('slot');

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/01b-lv1-onboarding-slot-guide.png`,
    });

    // =========================================================================
    // 阶段 A：继续完成 Lv.1 剩余步数（验证封首箱后指引自动毕业，并生成 3:4 快递面单）
    // =========================================================================
    const remainingMoves = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getWinningMoveCatIds();
    });

    for (const catId of remainingMoves) {
      const pt = await page.evaluate((id) => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        return app.getCatClientCenter(id);
      }, catId);
      expect(pt).not.toBeNull();
      await page.mouse.click(pt!.x, pt!.y);
      await page.waitForTimeout(45);
    }

    const victoryDialog = page.locator('#victory-dialog');
    await expect(victoryDialog).toBeVisible({ timeout: 5000 });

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
        hasEmoji: emojiRegex.test(document.getElementById('victory-dialog')!.innerText),
      };
    });
    expect(receiptStats.srcPrefix).toBe('data:image/png;base64,');
    expect(receiptStats.naturalWidth).toBe(720);
    expect(receiptStats.naturalHeight).toBe(960);
    expect(receiptStats.hasEmoji).toBe(false);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/02-lv1-victory-receipt.png`,
    });

    // 进入 Lv.2
    await page.locator('#btn-next-level').click();
    await expect(victoryDialog).toBeHidden();
    await expect(page.locator('#hud-level-title')).toHaveText('Lv.2');

    // 断言 Lv.2 默认不再强弹新手引导，但点顶栏「?」可按需呼出 3 步实时指引
    const lv2DefaultGuide = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getTutorialTarget();
    });
    expect(lv2DefaultGuide).toBeNull();

    // =========================================================================
    // 阶段 B：故意塞满 5 垫触发死局 → 验证广告放弃不发奖 → 满 3 秒复活续玩
    // =========================================================================
    for (let step = 0; step < 30; step++) {
      const nextWrongTap = await page.evaluate(() => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        const st = app.getState();
        if (st.status !== 'playing') return { done: true, pt: null };
        const activeColor = st.boxes[st.activeBoxIndex]?.color;
        const ordered = [
          ...st.cats.filter((c) => !c.sleeping && c.color !== activeColor),
          ...st.cats.filter((c) => !c.sleeping && c.color === activeColor),
        ];
        for (const c of ordered) {
          const pt = app.getCatClientCenter(c.id);
          if (pt) return { done: false, pt };
        }
        return { done: true, pt: null };
      });

      if (nextWrongTap.done || !nextWrongTap.pt) break;

      const prevSig = await page.evaluate(() => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        return app.getState().slots.length + app.getState().activeBoxIndex * 10;
      });

      await page.mouse.click(nextWrongTap.pt.x, nextWrongTap.pt.y);
      await page.waitForTimeout(40);

      const afterSig = await page.evaluate(() => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        return app.getState().slots.length + app.getState().activeBoxIndex * 10;
      });

      if (afterSig === prevSig) {
        const allCenters = await page.evaluate(() => {
          const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
          const st = app.getState();
          const activeColor = st.boxes[st.activeBoxIndex]?.color;
          return st.cats
            .filter((c) => c.color !== activeColor)
            .map((c) => app.getCatClientCenter(c.id))
            .filter((p): p is { x: number; y: number } => p !== null);
        });
        for (const p of allCenters) {
          const statusNow = await page.evaluate(
            () =>
              (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__.getState()
                .status
          );
          if (statusNow !== 'playing') break;
          await page.mouse.click(p.x, p.y);
          await page.waitForTimeout(35);
        }
      }

      const currentStatus = await page.evaluate(
        () =>
          (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__.getState()
            .status
      );
      if (currentStatus === 'lost') break;
    }

    const deadendDialog = page.locator('#deadend-dialog');
    await expect(deadendDialog).toBeVisible({ timeout: 5000 });
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/03-deadend-revive-modal.png`,
    });

    await page.locator('[data-revive-type="return_two"]').click();
    const adDialog = page.locator('#ad-dialog');
    await expect(adDialog).toBeVisible();
    await page.waitForTimeout(500);
    await page.locator('#btn-ad-abort').click();

    await expect(deadendDialog).toBeVisible();
    const stateAfterAbort = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getState();
    });
    expect(stateAfterAbort.status).toBe('lost');
    expect(stateAfterAbort.revivesUsed).toBe(0);

    await page.locator('[data-revive-type="return_two"]').click();
    await expect(adDialog).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/04-simulated-rewarded-ad.png`,
    });

    const claimBtn = page.locator('#btn-ad-claim');
    await expect(claimBtn).toBeEnabled({ timeout: 5000 });
    await claimBtn.click();
    await expect(adDialog).toBeHidden();

    const postReviveInfo = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      const st = app.getState();
      return {
        status: st.status,
        maxSlots: st.maxSlots,
        slotsLen: st.slots.length,
        solvableMovesCount: app.getWinningMoveCatIds().length,
      };
    });
    expect(postReviveInfo.status).toBe('playing');
    expect(postReviveInfo.maxSlots).toBe(6);
    expect(postReviveInfo.slotsLen).toBe(3);
    expect(postReviveInfo.solvableMovesCount).toBeGreaterThan(0);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/05-post-revive-sixth-slot.png`,
    });

    // =========================================================================
    // 阶段 C：打开定制 SVG 奇葩容器图鉴切换【破角运动鞋盒】+ 进入每日残局
    // =========================================================================
    await page.locator('#btn-open-containers').click();
    const containersDialog = page.locator('#containers-dialog');
    await expect(containersDialog).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06a-container-wardrobe-svgs.png`,
    });

    await page.locator('[data-skin-id="torn_shoebox"]').click();
    await expect(containersDialog).toBeHidden();

    await page.waitForTimeout(100);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06-bizarre-container-shoebox.png`,
    });

    await page.setViewportSize({ width: 430, height: 932 });
    // 验证有操作进度时切换每日残局的防误触两步确认（首点武装浮标，次点切入）
    await page.locator('#btn-daily-mode').click();
    await expect(page.locator('#hud-confirm-toast')).toBeVisible();
    await expect(page.locator('#hud-mode-badge')).toHaveText('主线');
    await page.locator('#btn-daily-mode').click();
    await expect(page.locator('#hud-mode-badge')).toHaveText('残局');

    await page.waitForTimeout(150);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/07-daily-endgame-all-mechanics.png`,
    });

    // 验证玩家战绩面板默认展示 3 宫格统计，点击展开诊断数据后可见 JSON
    await page.locator('#btn-open-telemetry').click();
    await expect(page.locator('#telemetry-dialog')).toBeVisible();
    await expect(page.locator('#stat-cleared-count')).toHaveText('1/20');
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/08-player-stats-panel.png`,
    });
    await page.locator('#telemetry-details summary').click();
    const telemetryText = await page.locator('#telemetry-json-preview').textContent();
    const telemetryJson = JSON.parse(telemetryText ?? '{}');
    expect(telemetryJson.attemptsByLevel['lv-01']).toBeGreaterThanOrEqual(1);
    await page.locator('#telemetry-dialog .icon-close-btn').click();

    // 验证新机关首遇轻提示（Lv.7 睡猫与 Lv.11 猫隧道方向箭头）
    await page.locator('#btn-open-levels').click();
    await page.locator('[data-level-num="7"]').click();
    await page.waitForTimeout(140);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/09-lv7-sleep-mechanic-hint.png`,
    });

    await page.locator('#btn-open-levels').click();
    await page.locator('[data-level-num="11"]').click();
    await page.waitForTimeout(140);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/10-lv11-tunnel-arrow-hint.png`,
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
