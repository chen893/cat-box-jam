import { describe, expect, it } from 'vitest';
import { MAIN_LEVELS, createGameState, openCandidateBox } from '@cat-box-jam/core';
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

describe('BoardRenderer 间隙瞬态提示与常驻气泡防撞', () => {
  it('瞬态小鱼干/报错胶囊激活期间抑制 mechanicHintBanner，过期后自动恢复', () => {
    const { renderer, setNow, renderAt } = createRecordingRenderer(375, 560);
    const lv2 = MAIN_LEVELS[1]!;
    const afterOneBox = openCandidateBox(createGameState(lv2), 0).state;

    renderer.setState(afterOneBox, { resetFx: true });
    renderer.setMechanicHintBanner({
      kind: 'two_docks_last_slot',
      text: '只剩 1 个空位',
    });

    const beforePill = renderAt(1000).map((d) => d.text);
    expect(beforePill).toContain('只剩 1 个空位');

    setNow(1000);
    renderer.triggerTransientPill('消耗 1 小鱼干撤回', 1750);

    const duringPill = renderAt(1250).map((d) => d.text);
    expect(duringPill).toContain('消耗 1 小鱼干撤回');
    expect(duringPill).not.toContain('只剩 1 个空位');

    for (const banner of [
      { kind: 'two_docks' as const, text: '最多同时放 2 个箱' },
      { kind: 'crux' as const, text: '加急单零救场额外奖鱼干' },
    ]) {
      renderer.setMechanicHintBanner(banner);
      const texts = renderAt(1500).map((d) => d.text);
      expect(texts).toContain('消耗 1 小鱼干撤回');
      expect(texts).not.toContain(banner.text);
    }

    const lv21 = MAIN_LEVELS[20]!;
    renderer.setState(createGameState(lv21), { resetFx: true });
    renderer.setMechanicHintBanner({
      kind: 'timid',
      text: '撤走邻格猫会吓它掉头',
    });
    expect(renderAt(2000).map((d) => d.text)).toContain('撤走邻格猫会吓它掉头');
    setNow(2000);
    renderer.triggerTransientPill('消耗 1 小鱼干撤回', 1750);
    const duringTimid = renderAt(2200).map((d) => d.text);
    expect(duringTimid).toContain('消耗 1 小鱼干撤回');
    expect(duringTimid).not.toContain('撤走邻格猫会吓它掉头');

    const afterExpiry = renderAt(3800).map((d) => d.text);
    expect(afterExpiry).not.toContain('消耗 1 小鱼干撤回');
    expect(afterExpiry).toContain('撤走邻格猫会吓它掉头');
  });

  it('手动提示气泡与「消耗 1 小鱼干开启提示」瞬态胶囊同时显示时纵向零重叠', () => {
    const { renderer, setNow, renderAt } = createRecordingRenderer(375, 560);
    const lv2 = createGameState(MAIN_LEVELS[1]!);
    renderer.setState(lv2, { resetFx: true });

    renderer.setTutorialTarget({
      source: 'manual_hint',
      moveType: 'box',
      candidateIndex: 0,
      targetDockIndex: 0,
      badgeText: '先开这个纸箱',
    });
    setNow(1000);
    renderer.triggerTransientPill('消耗 1 小鱼干开启提示', 1750);

    const boxFrame = renderAt(1100);
    const boxToast = boxFrame.find((d) => d.text === '消耗 1 小鱼干开启提示');
    const boxGuide = boxFrame.find((d) => d.text === '先开这个纸箱');
    expect(boxToast).toBeDefined();
    expect(boxGuide).toBeDefined();
    expect(Math.abs(boxGuide!.y - boxToast!.y)).toBeGreaterThanOrEqual(26);

    const topRowCat =
      lv2.cats.find((c) => c.head.y === 0) ?? lv2.cats[0]!;
    renderer.setTutorialTarget({
      source: 'manual_hint',
      moveType: 'cat',
      catId: topRowCat.id,
      targetDockIndex: 0,
      badgeText: '点这只猫钻箱',
    });
    const catFrame = renderAt(1200);
    const catToast = catFrame.find((d) => d.text === '消耗 1 小鱼干开启提示');
    const catGuide = catFrame.find((d) => d.text === '点这只猫钻箱');
    expect(catToast).toBeDefined();
    expect(catGuide).toBeDefined();
    expect(Math.abs(catGuide!.y - catToast!.y)).toBeGreaterThanOrEqual(26);
  });
});
