import { describe, expect, it } from 'vitest';
import { MAIN_LEVELS, createGameState } from '@cat-box-jam/core';
import {
  BoardRenderer,
  type BoardCanvasHost,
  type CanvasLike,
} from '@cat-box-jam/render';

interface DrawnTextCall {
  text: string;
  x: number;
  y: number;
}

function createRecordingRenderer(width = 375, height = 560) {
  let currentNowMs = 1000;
  const drawnTexts: DrawnTextCall[] = [];
  let tx = 0;
  let ty = 0;
  const transformStack: Array<{ tx: number; ty: number }> = [];

  const ctx = new Proxy(
    {
      save: () => {
        transformStack.push({ tx, ty });
      },
      restore: () => {
        const prev = transformStack.pop();
        if (prev) {
          tx = prev.tx;
          ty = prev.ty;
        }
      },
      setTransform: () => {
        tx = 0;
        ty = 0;
      },
      translate: (dx: number, dy: number) => {
        tx += dx;
        ty += dy;
      },
      fillText: (text: string, x: number, y: number) => {
        drawnTexts.push({ text: String(text), x: tx + x, y: ty + y });
      },
      measureText: (text: string) => ({ width: String(text).length * 11 }),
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
    getLogicalSize: () => ({ width, height }),
    getDevicePixelRatio: () => 2,
    clientToCanvasLogical: (x, y) => ({ x, y }),
    createOffscreenCanvas: () => null,
    now: () => currentNowMs,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    isHidden: () => false,
    onVisibilityChange: () => () => {},
  };

  const renderer = new BoardRenderer(canvas, host);
  return {
    renderer,
    drawnTexts,
    setNow: (ms: number) => {
      currentNowMs = ms;
    },
    renderAt: (ms: number) => {
      currentNowMs = ms;
      drawnTexts.length = 0;
      renderer.renderFrame(ms, true);
      return [...drawnTexts];
    },
  };
}

describe('BoardRenderer 间隙瞬态提示与情境引导', () => {
  it('瞬态报错胶囊激活期间抑制胆小猫气泡，过期后自动恢复，且余箱弹层零说教横幅', () => {
    const { renderer, setNow, renderAt } = createRecordingRenderer(375, 560);
    const lv21 = MAIN_LEVELS[20]!;
    renderer.setState(createGameState(lv21), { resetFx: true });
    renderer.setMechanicHintBanner({
      kind: 'timid',
      text: '有猫路过会掉头',
    });
    expect(renderAt(2000).map((d) => d.text)).toContain('有猫路过会掉头');
    setNow(2000);
    renderer.triggerTransientPill('先装满一个空出位置', 1750);
    const duringTimid = renderAt(2200).map((d) => d.text);
    expect(duringTimid).toContain('先装满一个空出位置');
    expect(duringTimid).not.toContain('有猫路过会掉头');

    const afterExpiry = renderAt(3800).map((d) => d.text);
    expect(afterExpiry).not.toContain('先装满一个空出位置');
    expect(afterExpiry).toContain('有猫路过会掉头');

    const lv4 = createGameState(MAIN_LEVELS[3]!);
    renderer.setState(lv4, { resetFx: true });
    renderer.setReserveOpen(true);
    const reserveTexts = renderAt(4000).map((d) => d.text);
    expect(reserveTexts.some((t) => t.includes('选箱后按顺序补入'))).toBe(false);
    expect(reserveTexts).toContain('1');
  });

  it('首关新手引导保留短句气泡，手动提示仅绘制聚光灯+虚线弧+肉垫且零文字气泡遮猫', () => {
    const { renderer, renderAt } = createRecordingRenderer(375, 560);
    const lv1 = createGameState(MAIN_LEVELS[0]!);
    renderer.setState(lv1, { resetFx: true });

    renderer.setTutorialTarget({
      source: 'lv1_onboarding',
      moveType: 'box',
      candidateIndex: 0,
      targetDockIndex: 0,
      badgeText: '点箱放上台',
    });
    expect(renderAt(1000).map((d) => d.text)).toContain('点箱放上台');

    const lv2 = createGameState(MAIN_LEVELS[1]!);
    renderer.setState(lv2, { resetFx: true });
    renderer.setTutorialTarget({
      source: 'manual_hint',
      moveType: 'box',
      candidateIndex: 0,
      targetDockIndex: 0,
      badgeText: '开大橘箱',
    });
    expect(renderAt(1100).map((d) => d.text)).not.toContain('开大橘箱');

    const topRowCat = lv2.cats.find((c) => c.head.y === 0) ?? lv2.cats[0]!;
    renderer.setTutorialTarget({
      source: 'manual_hint',
      moveType: 'cat',
      catId: topRowCat.id,
      targetDockIndex: 0,
      badgeText: '点它钻箱',
    });
    expect(renderAt(1200).map((d) => d.text)).not.toContain('点它钻箱');
  });
});
