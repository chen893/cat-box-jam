import { describe, expect, it, vi } from 'vitest';
import {
  CONTAINER_SKINS,
  LOUNGE_CATS,
  MAIN_LEVELS,
  createGameState,
  openCandidateBox,
} from '@cat-box-jam/core';
import {
  BoardRenderer,
  CAT_CARD_HEIGHT,
  CAT_CARD_WIDTH,
  RECEIPT_HEIGHT,
  RECEIPT_WIDTH,
  computeDockCapacityBadgeRect,
  computeGuideFlowArc,
  drawCatContainerBox,
  drawCatExpressReceipt,
  drawCatPolaroidCard,
  PetCatRenderer,
  rectsIntersect,
  resolveNonOverlappingBubbleBox,
  sampleQuadraticBezier,
  type BoardCanvasHost,
  type CanvasLike,
} from '@cat-box-jam/render';

function createStubCanvas(): CanvasLike {
  const ctx = new Proxy(
    {
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    },
    {
      get(target, prop) {
        if (prop in target) {
          return target[prop as keyof typeof target];
        }
        return () => {};
      },
    }
  ) as unknown as CanvasRenderingContext2D;

  return {
    width: 0,
    height: 0,
    getContext: () => ctx,
  };
}

function createStubHost(): BoardCanvasHost {
  let nowMs = 1000;
  return {
    getLogicalSize: () => ({ width: 390, height: 420 }),
    getDevicePixelRatio: () => 2,
    clientToCanvasLogical: (x, y) => ({ x, y }),
    createOffscreenCanvas: () => null,
    now: () => {
      nowMs += 16;
      return nowMs;
    },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    isHidden: () => false,
    onVisibilityChange: () => () => {},
  };
}

describe('独立无纸箱「大福猫横撸」弹簧物理与视觉不变量', () => {
  it('头顶压耳 → 脊背波浪 → 臀部翘高与问号尾 → 连撸满槽液化高潮 → 松手补蹭收敛', () => {
    const onFurBrush = vi.fn();
    const onPurrIntensity = vi.fn();
    const onBlissStep = vi.fn();
    const onClimaxMeow = vi.fn();
    const onNuzzle = vi.fn();

    const renderer = new PetCatRenderer(createStubCanvas(), createStubHost(), {
      onFurBrush,
      onPurrIntensity,
      onBlissStep,
      onClimaxMeow,
      onNuzzle,
    });

    // 1. 待机态：躯干长宽比严格 <= 1.5:1（绝无香肠拉长）
    renderer.renderFrame(1 / 60);
    const idleSnap = renderer.getStateSnapshot();
    expect(idleSnap.bodyAspectRatio).toBeLessThanOrEqual(1.5);
    expect(idleSnap.bliss01).toBe(0);
    expect(idleSnap.climaxActive).toBe(false);

    const zone = renderer.getStrokeZoneLogical();

    // 2. 摸头顶：双耳惬意后压
    renderer.handlePointerDown(zone.headX, zone.spineY);
    for (let i = 0; i < 12; i++) {
      renderer.handlePointerMove(zone.headX + i * 2, zone.spineY);
      renderer.renderFrame(1 / 60);
    }
    const headSnap = renderer.getStateSnapshot();
    expect(headSnap.earPress01).toBeGreaterThan(0.35);

    // 3. 横撸滑过脊背直达臀部：屁股弹性翘高 + 尾巴竖成问号 + 顺毛音效触发
    for (let step = 1; step <= 24; step++) {
      const t = step / 24;
      const x = zone.headX + (zone.rumpX - zone.headX) * t;
      renderer.handlePointerMove(x, zone.spineY);
      renderer.renderFrame(1 / 60);
    }
    const rumpSnap = renderer.getStateSnapshot();
    expect(rumpSnap.rumpLiftPx).toBeGreaterThan(3);
    expect(rumpSnap.tailAlert01).toBeGreaterThan(0.4);
    expect(rumpSnap.bliss01).toBeGreaterThan(0.25);
    expect(onFurBrush).toHaveBeenCalled();

    // 4. 继续左右往返顺毛至 ~2.5s：稳定触发满槽高潮 + 麻薯摊软液化 + 短喵
    for (let pass = 0; pass < 4; pass++) {
      const reverse = pass % 2 === 1;
      for (let step = 0; step <= 18; step++) {
        const t = reverse ? 1 - step / 18 : step / 18;
        const x = zone.headX + (zone.rumpX - zone.headX) * t;
        renderer.handlePointerMove(x, zone.spineY);
        renderer.renderFrame(1 / 30);
      }
    }
    const climaxSnap = renderer.getStateSnapshot();
    expect(climaxSnap.climaxActive).toBe(true);
    expect(climaxSnap.climaxCount).toBe(1);
    expect(climaxSnap.melt01).toBeGreaterThan(0.65);
    expect(onClimaxMeow).toHaveBeenCalledTimes(1);
    expect(onBlissStep).toHaveBeenCalled();
    expect(
      onPurrIntensity.mock.calls.some((call) => Number(call[0]) >= 0.65)
    ).toBe(true);

    // 5. 松手瞬间触发意犹未尽补蹭（含补蹭鼻息回调），并在 0.6s 后平滑收敛归零
    renderer.handlePointerUp();
    expect(renderer.getStateSnapshot().nuzzleActive).toBe(true);
    expect(onNuzzle).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 45; i++) {
      renderer.renderFrame(1 / 60);
    }
    const settledSnap = renderer.getStateSnapshot();
    expect(settledSnap.nuzzleActive).toBe(false);
    expect(settledSnap.earPress01).toBeLessThan(0.1);
    expect(settledSnap.rumpLiftPx).toBeLessThan(1.5);

    // 离开撸猫室（stop）时呼噜声必定归零防泄露
    renderer.stop();
    const lastPurrCall = onPurrIntensity.mock.calls[onPurrIntensity.mock.calls.length - 1];
    expect(lastPurrCall?.[0]).toBe(0);
  });

  it('全部 15 种花色（含招财锦鲤与蜜桃奶酥）渲染、投喂小鱼干高潮与极端 dt / NaN 触控输入下零崩溃', () => {
    const onClimaxMeow = vi.fn();
    const renderer = new PetCatRenderer(createStubCanvas(), createStubHost(), {
      onClimaxMeow,
    });

    expect(LOUNGE_CATS.length).toBe(15);
    for (const cat of LOUNGE_CATS) {
      renderer.setCat(cat.id);
      renderer.renderFrame(1 / 60);
      const snap = renderer.getStateSnapshot();
      expect(snap.catId).toBe(cat.id);
      expect(snap.bodyAspectRatio).toBeLessThanOrEqual(1.5);
    }

    // 切到限定「招财锦鲤」投喂小鱼干：瞬间满槽幸福麻薯态并触发短喵回调
    renderer.setCat('lucky_koi');
    renderer.feedFishTreat();
    const treatSnap = renderer.getStateSnapshot();
    expect(treatSnap.catId).toBe('lucky_koi');
    expect(treatSnap.bliss01).toBe(1);
    expect(treatSnap.climaxActive).toBe(true);
    expect(onClimaxMeow).toHaveBeenCalledTimes(1);

    // 注入非法坐标与超大/零/负 dt
    renderer.handlePointerDown(Number.NaN, Number.POSITIVE_INFINITY);
    renderer.handlePointerMove(Number.NaN, -10000);
    renderer.renderFrame(0);
    renderer.renderFrame(-0.5);
    renderer.renderFrame(10);
    renderer.handlePointerUp();

    const snap = renderer.getStateSnapshot();
    expect(Number.isFinite(snap.bliss01)).toBe(true);
    expect(Number.isFinite(snap.melt01)).toBe(true);
    expect(Number.isFinite(snap.earPress01)).toBe(true);
    expect(Number.isFinite(snap.rumpLiftPx)).toBe(true);
    expect(Number.isFinite(snap.tailAlert01)).toBe(true);
    expect(Number.isFinite(snap.bodyAspectRatio)).toBe(true);
  });

  it('有独立位图的猫使用分层形变绘制，其余花色使用手绘', () => {
    const drawImageSpy = vi.fn();
    const ctx = new Proxy(
      {
        drawImage: drawImageSpy,
        measureText: () => ({ width: 40 }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        createRadialGradient: () => ({ addColorStop: () => {} }),
      },
      {
        get(target, prop) {
          if (prop in target) {
            return target[prop as keyof typeof target];
          }
          return () => {};
        },
      }
    ) as unknown as CanvasRenderingContext2D;

    const canvas: CanvasLike = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    };

    const host: BoardCanvasHost = {
      ...createStubHost(),
      createOffscreenCanvas: (w, h) => ({
        width: w,
        height: h,
        getContext: () => ctx,
      }),
    };

    const fakeImg = (w: number, h: number): CanvasImageSource =>
      ({ naturalWidth: w, naturalHeight: h, width: w, height: h, complete: true }) as unknown as CanvasImageSource;

    const renderer = new PetCatRenderer(canvas, host);
    expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(false);

    const cats: Partial<Record<(typeof LOUNGE_CATS)[number]['id'], CanvasImageSource>> = {
      orange_tabby: fakeImg(600, 600),
      cow_cat: fakeImg(600, 600),
      void_cat: fakeImg(600, 600),
      calico_cat: fakeImg(600, 600),
      siamese_cat: fakeImg(600, 600),
      ragdoll_cat: fakeImg(600, 600),
      lucky_koi: fakeImg(600, 600),
    };
    renderer.setAssets({ bg: fakeImg(640, 853), hand: fakeImg(460, 482), cats });

    const zone = renderer.getStrokeZoneLogical();
    renderer.handlePointerDown(zone.headX, zone.spineY);
    renderer.handlePointerMove(zone.rumpX, zone.spineY);
    renderer.renderFrame(1 / 60);

    expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(true);
    expect(drawImageSpy.mock.calls.length).toBeGreaterThanOrEqual(30);

    for (const cat of LOUNGE_CATS) {
      renderer.setCat(cat.id);
      renderer.renderFrame(1 / 60);
      expect(renderer.getPosterArtForCat(cat.id).catImage).toBe(cats[cat.id] ?? null);
      expect(renderer.getStateSnapshot().usingPainterlyArt).toBe(Boolean(cats[cat.id]));
    }
  });

  it('15 只猫咪纯单机平滑覆盖全 6 章 60 关与 7 日签限定，3:4 拍立得/面单兼容全 7 种容器与太阳码注入', () => {
    expect(LOUNGE_CATS.length).toBe(15);
    expect(LOUNGE_CATS.filter((c) => c.exclusiveSource === 'checkin_day7')).toHaveLength(1);

    const canvas = createStubCanvas();
    canvas.width = CAT_CARD_WIDTH;
    canvas.height = CAT_CARD_HEIGHT;
    const ctx = canvas.getContext('2d')!;
    const fakeCode = {
      naturalWidth: 256,
      naturalHeight: 256,
      width: 256,
      height: 256,
      complete: true,
    } as unknown as CanvasImageSource;

    for (const platform of ['web', 'xhs', 'wechat-game'] as const) {
      const polaroidTexts: string[] = [];
      const polaroidCtx = new Proxy(
        {
          fillText: (text: string) => {
            polaroidTexts.push(String(text));
          },
          measureText: () => ({ width: 40 }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
        },
        {
          get(target, prop) {
            if (prop in target) return target[prop as keyof typeof target];
            return () => {};
          },
        }
      ) as unknown as CanvasRenderingContext2D;

      drawCatPolaroidCard(polaroidCtx, {
        catId: 'lucky_koi',
        stationRankTitle: '猫箱大师',
        completedMainCount: 18,
        dateText: '2026-11-30',
        platform,
        miniProgramCodeImage: platform === 'wechat-game' ? fakeCode : null,
      });
      expect(polaroidTexts).toContain('招财锦鲤');
      expect(polaroidTexts.some((t) => t.includes('猫箱大师 · 已通 18 关'))).toBe(true);
      expect(polaroidTexts.some((t) => t.includes('摸一下'))).toBe(false);
    }

    expect(CONTAINER_SKINS.length).toBe(7);
    const lv1 = MAIN_LEVELS[0]!;
    for (const skin of CONTAINER_SKINS) {
      drawCatContainerBox(ctx, {
        x: 20,
        y: 20,
        w: 120,
        h: 96,
        skin: skin.id,
        color: 'orange',
        filled: 2,
        capacity: 3,
        isActive: true,
        sealProgress01: 0,
        timeSec: 1.2,
      });

      const texts: string[] = [];
      const receiptCtx = new Proxy(
        {
          fillText: (text: string) => {
            texts.push(String(text));
          },
          measureText: () => ({ width: 40 }),
          createLinearGradient: () => ({ addColorStop: () => {} }),
          createRadialGradient: () => ({ addColorStop: () => {} }),
        },
        {
          get(target, prop) {
            if (prop in target) return target[prop as keyof typeof target];
            return () => {};
          },
        }
      ) as unknown as CanvasRenderingContext2D;

      drawCatExpressReceipt(receiptCtx, {
        level: lv1,
        revivesUsed: 0,
        containerSkin: skin.id,
        completedDateText: '2026-12-02',
        featuredCatId: 'peach_mochi',
        stampCatId: 'peach_mochi',
        stampMaxedHeart: true,
        platform: 'wechat-game',
        miniProgramCodeImage: fakeCode,
        winStreak: 5,
      });
      expect(texts).toContain(`CAT-20261202-${lv1.id.toUpperCase()}`);
      expect(texts.some((t) => t.includes('通关步数'))).toBe(false);
      expect(texts.some((t) => t.includes('CLUTCH MASTER'))).toBe(false);
      expect(texts.some((t) => t.includes('备注'))).toBe(false);
      expect(texts.some((t) => t.includes('挑战同款猫局'))).toBe(false);
    }
    expect(RECEIPT_WIDTH).toBe(720);
    expect(RECEIPT_HEIGHT).toBe(960);
  });

  it('BoardRenderer 小屏像素预算（320x568 & 375x667 承载高密盘面）与候选箱/打包台命中检测', () => {
    const lv60 = MAIN_LEVELS[MAIN_LEVELS.length - 1]!;
    expect(lv60.cols).toBeGreaterThanOrEqual(7);
    expect(lv60.rows).toBeGreaterThanOrEqual(7);

    const checkViewport = (width: number, height: number, minCell: number) => {
      const host: BoardCanvasHost = {
        ...createStubHost(),
        getLogicalSize: () => ({ width, height }),
      };
      const renderer = new BoardRenderer(createStubCanvas(), host);
      const state = createGameState(lv60);
      renderer.setState(state);
      const layout = renderer.getLayout()!;
      expect(layout.cellSize).toBeGreaterThanOrEqual(minCell);
      expect(layout.candidateRects.length).toBe(3);
      expect(layout.dockRects.length).toBe(2);

      // 候选箱命中检测
      const c0 = layout.candidateRects[0]!;
      expect(renderer.hitTestCandidateBox(c0.x + c0.w * 0.5, c0.y + c0.h * 0.5)).toBe(0);
      // 打包台为空时命中返回 null，开箱后可精准命中 0 号打包台
      const d0 = layout.dockRects[0]!;
      expect(renderer.hitTestDock(d0.x + d0.w * 0.5, d0.y + d0.h * 0.5)).toBeNull();
      const opened = openCandidateBox(state, 0);
      expect(opened.changed).toBe(true);
      renderer.setState(opened.state);
      expect(renderer.hitTestDock(d0.x + d0.w * 0.5, d0.y + d0.h * 0.5)).toBe(0);

      renderer.triggerVictoryCelebration(25);
      renderer.renderFrame(host.now());
      renderer.stopLoop();
    };

    checkViewport(375, 667, 34);
    checkViewport(320, 568, 28);
  });

  it('顶栏候选箱槽位原地补位零横移：开箱与耗尽待取箱均不挤歪相邻槽位', () => {
    const lv3 = MAIN_LEVELS[2]!;
    expect(lv3.boxes.length).toBeGreaterThanOrEqual(4);

    const host: BoardCanvasHost = {
      ...createStubHost(),
      getLogicalSize: () => ({ width: 390, height: 844 }),
    };
    const renderer = new BoardRenderer(createStubCanvas(), host);
    const s0 = createGameState(lv3);
    renderer.setState(s0);

    const initialLayout = renderer.getLayout()!;
    const slot0 = { ...initialLayout.candidateRects[0]! };
    const slot1 = { ...initialLayout.candidateRects[1]! };
    const slot2 = { ...initialLayout.candidateRects[2]! };
    const b1Id = s0.candidates[1]!.id;
    const b2Id = s0.candidates[2]!.id;
    const b3Id = s0.reserve[0]!.id;

    const openedFirst = openCandidateBox(s0, 0);
    expect(openedFirst.changed).toBe(true);
    renderer.setState(openedFirst.state);

    const afterFirstLayout = renderer.getLayout()!;
    expect(afterFirstLayout.candidateRects[0]!.x).toBeCloseTo(slot0.x, 4);
    expect(afterFirstLayout.candidateRects[1]!.x).toBeCloseTo(slot1.x, 4);
    expect(afterFirstLayout.candidateRects[2]!.x).toBeCloseTo(slot2.x, 4);
    expect(afterFirstLayout.candidateRects[1]!.w).toBeCloseTo(slot1.w, 4);

    const hitSlot1Idx = renderer.hitTestCandidateBox(
      slot1.x + slot1.w * 0.5,
      slot1.y + slot1.h * 0.5
    );
    expect(hitSlot1Idx).not.toBeNull();
    expect(openedFirst.state.candidates[hitSlot1Idx!]!.id).toBe(b1Id);

    const hitSlot0RefilledIdx = renderer.hitTestCandidateBox(
      slot0.x + slot0.w * 0.5,
      slot0.y + slot0.h * 0.5
    );
    expect(hitSlot0RefilledIdx).not.toBeNull();
    expect(openedFirst.state.candidates[hitSlot0RefilledIdx!]!.id).toBe(b3Id);

    let drainedState = openedFirst.state;
    while (drainedState.candidates.length > 2) {
      const idx = drainedState.candidates.findIndex(
        (b) => b.id !== b1Id && b.id !== b2Id
      );
      if (idx === -1) break;
      const step = openCandidateBox(drainedState, idx);
      if (!step.changed) break;
      drainedState = step.state;
    }
    renderer.setState(drainedState);

    const afterDrainLayout = renderer.getLayout()!;
    expect(afterDrainLayout.candidateRects[1]!.x).toBeCloseTo(slot1.x, 4);
    expect(afterDrainLayout.candidateRects[2]!.x).toBeCloseTo(slot2.x, 4);
    expect(
      renderer.hitTestCandidateBox(slot0.x + slot0.w * 0.5, slot0.y + slot0.h * 0.5)
    ).toBeNull();
    const hitB1AfterDrain = renderer.hitTestCandidateBox(
      slot1.x + slot1.w * 0.5,
      slot1.y + slot1.h * 0.5
    );
    expect(hitB1AfterDrain).not.toBeNull();
    expect(drainedState.candidates[hitB1AfterDrain!]!.id).toBe(b1Id);
  });

  it('Lv.1 引导流向虚线避让打包箱右下角 1/2 容量角标，且机制气泡永不压住红框阻挡猫', () => {
    const lv1 = MAIN_LEVELS[0]!;
    const host: BoardCanvasHost = {
      ...createStubHost(),
      getLogicalSize: () => ({ width: 390, height: 680 }),
    };
    const renderer = new BoardRenderer(createStubCanvas(), host);
    const s0 = createGameState(lv1);
    renderer.setState(s0);
    const layout = renderer.getLayout()!;
    const dock0 = layout.dockRects[0]!;
    const badgeRect = computeDockCapacityBadgeRect(dock0);

    const catHead = s0.cats[1]!.head;
    const from = {
      x: layout.gridOriginX + (catHead.x + 0.5) * layout.cellSize,
      y: layout.gridOriginY + (catHead.y + 0.5) * layout.cellSize,
    };
    const rawSeat1 = {
      x: dock0.x + dock0.w * 0.5 + 16,
      y: dock0.y + Math.max(18, dock0.h * 0.34),
    };
    const arc = computeGuideFlowArc(from, rawSeat1, dock0);
    const points = sampleQuadraticBezier(arc.from, arc.ctrl, arc.to, 40);
    for (const pt of points) {
      const insideBadge =
        pt.x >= badgeRect.x - 2 &&
        pt.x <= badgeRect.x + badgeRect.w + 2 &&
        pt.y >= badgeRect.y - 2 &&
        pt.y <= badgeRect.y + badgeRect.h + 2;
      expect(insideBadge).toBe(false);
    }

    const gridW = s0.cols * layout.cellSize;
    const blockerRect = {
      x: layout.gridOriginX + gridW * 0.5 - 32,
      y: layout.gridOriginY - 8,
      w: 64,
      h: 64,
    };
    const resolved = resolveNonOverlappingBubbleBox({
      layoutWidth: layout.width,
      layoutHeight: layout.height,
      gapCenterY: (dock0.y + dock0.h + layout.gridOriginY) * 0.5,
      anchorX: layout.gridOriginX + gridW * 0.5,
      anchorY: layout.gridOriginY + 2,
      placeBelow: false,
      bw: 152,
      bh: 34,
      tailH: 7,
      avoidRects: [blockerRect],
    });
    const fullBubbleRect = {
      x: resolved.bx,
      y: resolved.placeBelow ? resolved.by - 7 : resolved.by,
      w: 152,
      h: 34 + 7 + 2,
    };
    expect(rectsIntersect(fullBubbleRect, blockerRect)).toBe(false);
  });
});
