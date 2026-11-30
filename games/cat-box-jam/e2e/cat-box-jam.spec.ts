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
  openHomeHub(catId?: string): void;
  closeHomeHub(): void;
  isHomeHubOpen(): boolean;
  getLoungeSnapshot(): {
    catId: string;
    chonk: string;
    nightMode: boolean;
    bliss01: number;
    gagActive: boolean;
    isDucked?: boolean;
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
  };
  getPetStrokeZoneClient(): {
    headX: number;
    spineY: number;
    rumpX: number;
    centerY: number;
  };
  triggerQuickPetBurst(): void;
  setLoungeNightMode(night: boolean): void;
  setLoungeChonk(level: 'slim' | 'normal' | 'chonk'): void;
  selectLoungeCat(catId: string): void;
  getLastReceiptModel(): {
    confession?: { kind: string; headline: string; catReply: string } | null;
    featuredCatId?: string;
    blameNoteCleared?: boolean;
  } | null;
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
      const hudBtnCount = document.querySelectorAll('header button').length;

      return {
        ratio: c.width / rect.width,
        nonTransparentPixels,
        hasEmojiInDom,
        svgCount,
        hudBtnCount,
        bodyFitsViewport:
          document.documentElement.scrollHeight <= window.innerHeight + 1 &&
          document.documentElement.scrollWidth <= window.innerWidth + 1,
      };
    });

    expect(initialAudit.ratio).toBeCloseTo(2, 1);
    expect(initialAudit.nonTransparentPixels).toBeGreaterThan(50);
    expect(initialAudit.hasEmojiInDom).toBe(false);
    expect(initialAudit.hudBtnCount).toBe(4);
    expect(initialAudit.svgCount).toBe(4);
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
    // 阶段 C：回到无框极简绘本主页 → 换装【破角运动鞋盒】→ 每日残局 → 驿站档案 → 选关
    // =========================================================================
    // 先验证局内重玩按钮的防误触两步确认（有操作进度时首点武装，不直接重开）
    await page.locator('#btn-restart').click();
    await expect(page.locator('#hud-confirm-toast')).toBeVisible();

    // 返回主页并校验无框极简绘本主页：标题可见、零 Emoji、零溢出
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-open-lounge').click();
    await expect(page.locator('#home-hub-view')).toBeVisible();
    await expect(page.locator('.hub-title')).toHaveText('猫猫钻纸箱');
    await page.waitForTimeout(260);

    const hubAudit = await page.evaluate(() => {
      const emojiRegex = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
      return {
        hasEmoji: emojiRegex.test(document.getElementById('home-hub-view')!.innerText),
        fits: document.documentElement.scrollHeight <= window.innerHeight + 1,
      };
    });
    expect(hubAudit.hasEmoji).toBe(false);
    expect(hubAudit.fits).toBe(true);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/11-home-hub-lounge-orange.png`,
    });

    // 从主页打开定制 SVG 奇葩容器图鉴切换【破角运动鞋盒】
    await page.locator('#btn-hub-containers').click();
    const containersDialog = page.locator('#containers-dialog');
    await expect(containersDialog).toBeVisible();
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06a-container-wardrobe-svgs.png`,
    });

    await page.locator('[data-skin-id="torn_shoebox"]').click();
    await expect(containersDialog).toBeHidden();

    // 回到局内查看鞋盒效果
    await page.locator('#btn-hub-play').click();
    await expect(page.locator('#home-hub-view')).toBeHidden();
    await page.waitForTimeout(120);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/06-bizarre-container-shoebox.png`,
    });

    // 经主页进入每日残局，并在大屏/平板纵高（768x1024）下校验暂存槽与棋盘无断层空白
    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-daily').click();
    await expect(page.locator('#hud-mode-badge')).toHaveText('残局');
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.waitForTimeout(180);

    const midGapPx = await page.evaluate(() => {
      const app = (
        window as unknown as {
          __CAT_BOX_APP__: {
            getLayout(): {
              slotsRect: { y: number; h: number };
              boardRect: { y: number };
            } | null;
          };
        }
      ).__CAT_BOX_APP__;
      const l = app.getLayout();
      if (!l) return 999;
      return l.boardRect.y - (l.slotsRect.y + l.slotsRect.h);
    });
    expect(midGapPx).toBeGreaterThanOrEqual(22);
    expect(midGapPx).toBeLessThanOrEqual(36);

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/07-daily-endgame-all-mechanics.png`,
    });

    // 验证驿站档案（原战绩面板）从主页顶部轻字职级打开，展示 3 宫格统计与诊断 JSON
    await page.setViewportSize({ width: 430, height: 932 });
    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-archive').click();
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

    // 验证新机关首遇轻提示（经主页选关进入 Lv.7 睡猫与 Lv.11 猫隧道方向箭头）
    await page.locator('#btn-hub-levels').click();
    await page.locator('[data-level-num="7"]').click();
    await page.waitForTimeout(140);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/09-lv7-sleep-mechanic-hint.png`,
    });

    await page.locator('#btn-open-lounge').click();
    await page.locator('#btn-hub-levels').click();
    await page.locator('[data-level-num="11"]').click();
    await page.waitForTimeout(140);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/10-lv11-tunnel-arrow-hint.png`,
    });

    // =========================================================================
    // 阶段 D：进入独立无纸箱「撸猫」页 → 真实多步横向拖动（待机 / 拱背问号尾 / 满槽液化弯眼）→ 换三花同步主页与 Lv.10 面单
    // =========================================================================
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('#btn-open-lounge').click();
    await expect(page.locator('#home-hub-view')).toBeVisible();
    await page.locator('#btn-hub-cats').click();
    await expect(page.locator('#pet-room-view')).toBeVisible();
    await page.waitForTimeout(220);

    const petAudit = await page.evaluate(() => {
      const emojiRegex = /[\p{Extended_Pictographic}\u2600-\u27BF]/u;
      return {
        hasEmoji: emojiRegex.test(document.getElementById('pet-room-view')!.innerText),
        fits: document.documentElement.scrollHeight <= window.innerHeight + 1,
      };
    });
    expect(petAudit.hasEmoji).toBe(false);
    expect(petAudit.fits).toBe(true);

    // 等待厚涂毛绒 WebP 位图解码完成并切入 28 条带形变模式
    await page.waitForFunction(
      () => {
        const app = (
          window as unknown as {
            __CAT_BOX_APP__?: { getPetSnapshot(): { usingPainterlyArt?: boolean } };
          }
        ).__CAT_BOX_APP__;
        return app?.getPetSnapshot().usingPainterlyArt === true;
      },
      { timeout: 5000 }
    );
    await page.waitForTimeout(140);

    // 帧 1：厚涂毛绒大橘待机静止态（满幅暖阳亚麻垫）
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/12a-pet-room-idle.png`,
    });

    const strokeZone = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getPetStrokeZoneClient();
    });

    // 帧 2：真实鼠标按下从头顶横滑至臀部，捕获脊背波浪 + 翘臀 + 问号尾态
    await page.mouse.move(strokeZone.headX, strokeZone.spineY);
    await page.mouse.down();
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      await page.mouse.move(
        strokeZone.headX + (strokeZone.rumpX - strokeZone.headX) * t,
        strokeZone.spineY
      );
      await page.waitForTimeout(28);
    }
    const midSnap = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getPetSnapshot();
    });
    expect(midSnap.bodyAspectRatio).toBeLessThanOrEqual(1.5);
    expect(midSnap.rumpLiftPx).toBeGreaterThan(2);
    expect(midSnap.tailAlert01).toBeGreaterThan(0.35);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/12b-pet-room-stroking.png`,
    });

    // 帧 3：继续来回顺毛至满槽高潮（全身麻薯摊软液化 + 幸福弯眼 + 飘心）
    for (let pass = 0; pass < 4; pass++) {
      const reverse = pass % 2 === 0;
      for (let i = 1; i <= 12; i++) {
        const t = reverse ? 1 - i / 12 : i / 12;
        await page.mouse.move(
          strokeZone.headX + (strokeZone.rumpX - strokeZone.headX) * t,
          strokeZone.spineY
        );
        await page.waitForTimeout(32);
      }
    }
    const climaxSnap = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getPetSnapshot();
    });
    expect(climaxSnap.climaxActive).toBe(true);
    expect(climaxSnap.melt01).toBeGreaterThan(0.5);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/12c-pet-room-climax-melt.png`,
    });

    // 松手验证意犹未尽补蹭
    await page.mouse.up();
    const afterRelease = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getPetSnapshot();
    });
    expect(afterRelease.nuzzleActive).toBe(true);

    // 点击底部圆形头像切换至 Lv.1 解锁的「三花」，并验证同步回主页与面单
    await page.locator('#pet-cat-rail [data-lounge-cat-id="calico_cat"]').click();
    await page.waitForTimeout(180);
    await page.screenshot({
      path: `${SCREENSHOT_DIR}/13-pet-room-calico.png`,
    });

    await page.locator('#btn-pet-back').click();
    await expect(page.locator('#home-hub-view')).toBeVisible();
    const homeSyncedCat = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getLoungeSnapshot().catId;
    });
    expect(homeSyncedCat).toBe('calico_cat');

    // 从主页点击「选关」进入 Lv.10 并通关，验证「本局猫的口供」面单与同画风「三花」见证圆章
    await page.locator('#btn-hub-levels').click();
    await page.locator('[data-level-num="10"]').click();
    await expect(page.locator('#home-hub-view')).toBeHidden();
    await page.waitForTimeout(120);

    const lv10Moves = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getWinningMoveCatIds();
    });
    for (const catId of lv10Moves) {
      const pt = await page.evaluate((id) => {
        const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
        return app.getCatClientCenter(id);
      }, catId);
      expect(pt).not.toBeNull();
      await page.mouse.click(pt!.x, pt!.y);
      await page.waitForTimeout(35);
    }

    await expect(victoryDialog).toBeVisible({ timeout: 5000 });
    await page.waitForTimeout(260);
    const lv10Receipt = await page.evaluate(() => {
      const app = (window as unknown as { __CAT_BOX_APP__: AppBridge }).__CAT_BOX_APP__;
      return app.getLastReceiptModel();
    });
    expect(lv10Receipt?.confession?.kind).toBe('double_seal');
    expect(lv10Receipt?.featuredCatId).toBe('calico_cat');

    await page.screenshot({
      path: `${SCREENSHOT_DIR}/14-lv10-confession-receipt.png`,
    });

    // 验证老玩家二次冷启动刷新直接落点在驿站猫窝主页
    await page.reload();
    await expect(page.locator('#home-hub-view')).toBeVisible({ timeout: 5000 });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
