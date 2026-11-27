import { describe, expect, it } from 'vitest';
import {
  applyPreUnlockSixthSlot,
  applyRevive,
  applyVerifiedRevive,
  canPreUnlockSixthSlot,
  CONTAINER_SKINS,
  createGameState,
  DEFAULT_AD_DURATION_MS,
  getAvailableReviveOptions,
  getDailyLevel,
  getMainLevel,
  isContainerUnlocked,
  isStateSolvable,
  isWarningState,
  MAIN_LEVELS,
  MAX_REVIVES_PER_LEVEL,
  RewardedAdGate,
  solveLevelAStar,
  solveStateAStar,
  tapCat,
  TelemetryRecorder,
  type GameState,
  type LevelDefinition,
} from '@cat-box-jam/core';
import { resolveStampBadge } from '@cat-box-jam/render';

function makeBaseTestLevel(): LevelDefinition {
  return {
    id: 'unit-base',
    levelNumber: 1,
    title: '单元测试基础盘',
    subtitle: '测试专用',
    tier: 'breeze',
    cols: 6,
    rows: 7,
    cats: [
      // 当前箱需求 orange x 2 (1x2 和 1x3 混排，统一算 1 坑)
      {
        id: 'o-1',
        color: 'orange',
        head: { x: 0, y: 0 },
        direction: 'left',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'o-2',
        color: 'orange',
        head: { x: 5, y: 1 },
        direction: 'right',
        length: 3,
        sleeping: false,
        paperBag: false,
      },
      // 下一箱需求 calico x 3 (测试猫垫自动连消)
      {
        id: 'c-1',
        color: 'calico',
        head: { x: 0, y: 2 },
        direction: 'left',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'c-2',
        color: 'calico',
        head: { x: 0, y: 3 },
        direction: 'left',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'c-3',
        color: 'calico',
        head: { x: 0, y: 4 },
        direction: 'left',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      // 第三箱 siamese x 2 + 第四箱 cow x 2 (用于凑满 5 垫触发预警与死局)
      {
        id: 's-1',
        color: 'siamese',
        head: { x: 5, y: 2 },
        direction: 'right',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 's-2',
        color: 'siamese',
        head: { x: 5, y: 3 },
        direction: 'right',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'w-1',
        color: 'cow',
        head: { x: 5, y: 4 },
        direction: 'right',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'w-2',
        color: 'cow',
        head: { x: 5, y: 5 },
        direction: 'right',
        length: 2,
        sleeping: false,
        paperBag: false,
      },
    ],
    tunnels: [],
    boxes: [
      { id: 'b-1', color: 'orange', capacity: 2 },
      { id: 'b-2', color: 'calico', capacity: 3 },
      { id: 'b-3', color: 'siamese', capacity: 2 },
      { id: 'b-4', color: 'cow', capacity: 2 },
    ],
  };
}

describe('核心玩法状态机与纸箱/卡槽规则', () => {
  it('严禁 1x1 可点猫，1x2 与 1x3 猫进箱统一占 1 坑', () => {
    const invalidLevel = makeBaseTestLevel();
    (invalidLevel.cats[0] as { length: number }).length = 1;
    expect(() => createGameState(invalidLevel)).toThrow(/1x1 cats are forbidden/);

    const validLevel = makeBaseTestLevel();
    let state = createGameState(validLevel);

    // o-1 (1x2) 与 o-2 (1x3) 同色匹配首箱 (capacity=2)，直飞入箱且均算 1 坑
    const r1 = tapCat(state, 'o-1');
    expect(r1.changed).toBe(true);
    expect(r1.state.slots.length).toBe(0);
    expect(r1.state.boxes[0]!.filled).toBe(1);

    const r2 = tapCat(r1.state, 'o-2');
    expect(r2.changed).toBe(true);
    expect(r2.state.boxes[0]!.sealed).toBe(true);
    expect(r2.state.activeBoxIndex).toBe(1);
    expect(r2.events.some((e) => e.type === 'box_sealed')).toBe(true);
    state = r2.state;
    expect(state.packedCatsCount).toBe(2);
  });

  it('不匹配猫入 5 格猫垫，新纸箱滑入自动吸走同色猫并支持连锁封箱', () => {
    const level = makeBaseTestLevel();
    let state = createGameState(level);

    // 先把 3 只三花猫和 1 只暹罗猫送进猫垫 -> 达到 4/5 红光炸毛预警态
    state = tapCat(state, 'c-1').state;
    state = tapCat(state, 'c-2').state;
    state = tapCat(state, 'c-3').state;
    const rWarn = tapCat(state, 's-1');
    state = rWarn.state;

    expect(state.slots.length).toBe(4);
    expect(isWarningState(state)).toBe(true);
    expect(canPreUnlockSixthSlot(state)).toBe(true);
    expect(rWarn.events.some((e) => e.type === 'warning_triggered')).toBe(true);

    // 此时点齐 2 只大橘封掉 b-1 -> b-2 (calico x 3) 滑入，猫垫 3 只三花自动进箱并立即连锁封掉 b-2 -> b-3 (siamese x 2) 滑入并吸走 s-1！
    state = tapCat(state, 'o-1').state;
    const rChain = tapCat(state, 'o-2');
    state = rChain.state;

    expect(state.boxes[0]!.sealed).toBe(true);
    expect(state.boxes[1]!.sealed).toBe(true);
    expect(state.activeBoxIndex).toBe(2);
    expect(state.boxes[2]!.filled).toBe(1); // s-1 已自动从猫垫飞入 b-3
    expect(state.slots.length).toBe(0);
  });

  it('5 垫全满且无法进箱立即判负，前方有挡撞臀回弹记录点不动坐标', () => {
    const blockedLevel: LevelDefinition = {
      id: 'unit-blocked',
      levelNumber: 2,
      title: '阻挡回弹测试',
      subtitle: '测试',
      tier: 'breeze',
      cols: 6,
      rows: 7,
      cats: [
        // front-cat 在 (3, 2)-(2, 2) 朝右无挡
        {
          id: 'front-cat',
          color: 'calico',
          head: { x: 3, y: 2 },
          direction: 'right',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
        // rear-cat 在 (1, 2)-(0, 2) 朝右被 front-cat 挡住
        {
          id: 'rear-cat',
          color: 'orange',
          head: { x: 1, y: 2 },
          direction: 'right',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
        {
          id: 'o-2',
          color: 'orange',
          head: { x: 0, y: 0 },
          direction: 'left',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
        {
          id: 'c-2',
          color: 'calico',
          head: { x: 0, y: 1 },
          direction: 'left',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
      ],
      tunnels: [],
      boxes: [
        { id: 'b-1', color: 'orange', capacity: 2 },
        { id: 'b-2', color: 'calico', capacity: 2 },
      ],
    };

    const st0 = createGameState(blockedLevel);
    const bumpRes = tapCat(st0, 'rear-cat');
    expect(bumpRes.changed).toBe(false);
    expect(bumpRes.events.some((e) => e.type === 'cat_blocked_bump')).toBe(true);
    expect(bumpRes.state.blockedTapCoords.length).toBe(1);

    // 测试 5 垫全满判负
    let stLoss = createGameState(makeBaseTestLevel());
    for (const id of ['c-1', 'c-2', 'c-3', 's-1', 's-2']) {
      stLoss = tapCat(stLoss, id).state;
    }
    expect(stLoss.slots.length).toBe(5);
    expect(stLoss.status).toBe('lost');
  });
});

describe('3 大真猫机关逻辑校验（呼呼睡猫 / 猫隧道 / 钻纸袋猫）', () => {
  it('呼呼睡猫：不可直点，支持后方撞屁股惊醒与邻格溜过惊醒两种方式', () => {
    const sleepLevel: LevelDefinition = {
      id: 'unit-sleep',
      levelNumber: 7,
      title: '睡猫双唤醒测试',
      subtitle: '测试',
      tier: 'breeze',
      cols: 6,
      rows: 7,
      cats: [
        // sleep-butt 在 (4, 1)-(3, 1) 朝右熟睡
        {
          id: 'sleep-butt',
          color: 'orange',
          head: { x: 4, y: 1 },
          direction: 'right',
          length: 2,
          sleeping: true,
          paperBag: false,
        },
        // bumper 在 (1, 1)-(0, 1) 朝右，正对 sleep-butt 屁股
        {
          id: 'bumper',
          color: 'calico',
          head: { x: 1, y: 1 },
          direction: 'right',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
        // sleep-adj 在 (2, 4)-(2, 5) 朝上熟睡
        {
          id: 'sleep-adj',
          color: 'orange',
          head: { x: 2, y: 4 },
          direction: 'up',
          length: 2,
          sleeping: true,
          paperBag: false,
        },
        // passer 在 (3, 5)-(3, 6) 朝下溜出，紧贴 sleep-adj 的 (2,5) 邻格
        {
          id: 'passer',
          color: 'calico',
          head: { x: 3, y: 6 },
          direction: 'down',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
      ],
      tunnels: [],
      boxes: [
        { id: 'b-1', color: 'orange', capacity: 2 },
        { id: 'b-2', color: 'calico', capacity: 2 },
      ],
    };

    let st = createGameState(sleepLevel);

    // 1) 直点睡猫无效
    const directTap = tapCat(st, 'sleep-butt');
    expect(directTap.changed).toBe(false);
    expect(directTap.events[0]?.type).toBe('cat_sleeping_tapped');

    // 2) 后方猫撞屁股回弹 -> 惊醒 sleep-butt，且 bumper 自身留在原位不占猫垫
    const bumpWake = tapCat(st, 'bumper');
    expect(bumpWake.changed).toBe(true);
    expect(bumpWake.state.slots.length).toBe(0);
    expect(
      bumpWake.state.cats.find((c) => c.id === 'sleep-butt')?.sleeping
    ).toBe(false);
    expect(
      bumpWake.events.some(
        (e) => e.type === 'cat_woke_up' && e.catId === 'sleep-butt' && e.reason === 'bumped'
      )
    ).toBe(true);
    st = bumpWake.state;

    // 3) 邻格有猫溜过 -> 惊醒 sleep-adj
    const passWake = tapCat(st, 'passer');
    expect(passWake.changed).toBe(true);
    expect(
      passWake.state.cats.find((c) => c.id === 'sleep-adj')?.sleeping
    ).toBe(false);
    expect(
      passWake.events.some(
        (e) =>
          e.type === 'cat_woke_up' && e.catId === 'sleep-adj' && e.reason === 'adjacent_pass'
      )
    ).toBe(true);
  });

  it('猫隧道与钻纸袋猫：洞口腾空自动钻出新猫，纸袋猫前方首次清空自动探头亮色', () => {
    const comboLevel: LevelDefinition = {
      id: 'unit-tunnel-bag',
      levelNumber: 16,
      title: '隧道与纸袋测试',
      subtitle: '测试',
      tier: 'standard',
      cols: 7,
      rows: 8,
      cats: [
        // gate-cat 横压在左边缘隧道 (0, 3) 的前格 (1, 3) 上，同时挡住下方的 paperBag 猫
        {
          id: 'gate-cat',
          color: 'orange',
          head: { x: 1, y: 2 },
          direction: 'up',
          length: 2, // 占据 (1,2) 与 (1,3)
          sleeping: false,
          paperBag: false,
        },
        // bag-cat 在 (1, 5)-(1, 6) 朝上，被 gate-cat 挡住，初始套着牛皮纸袋
        {
          id: 'bag-cat',
          color: 'calico',
          head: { x: 1, y: 5 },
          direction: 'up',
          length: 2,
          sleeping: false,
          paperBag: true,
        },
        {
          id: 'o-extra',
          color: 'orange',
          head: { x: 6, y: 0 },
          direction: 'right',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
      ],
      tunnels: [
        {
          id: 't-left',
          pos: { x: 0, y: 3 },
          direction: 'right',
          queue: [{ id: 't-spawn-1', color: 'calico', length: 2 }],
        },
      ],
      boxes: [
        { id: 'b-1', color: 'orange', capacity: 2 },
        { id: 'b-2', color: 'calico', capacity: 2 },
      ],
    };

    const st0 = createGameState(comboLevel);
    expect(st0.tunnels[0]!.queue.length).toBe(1);
    expect(st0.cats.find((c) => c.id === 'bag-cat')?.paperBag).toBe(true);

    // 点走 gate-cat：(1,3) 腾空后隧道猫 t-spawn-1 自动钻出占据 (1,3)-(2,3)；
    // 注意 t-spawn-1 又挡住了 (1,3)，所以 bag-cat 此时仍被 t-spawn-1 挡住，不提前亮色！
    const step1 = tapCat(st0, 'gate-cat');
    expect(step1.events.some((e) => e.type === 'tunnel_spawned')).toBe(true);
    expect(step1.state.tunnels[0]!.queue.length).toBe(0);
    expect(step1.state.cats.some((c) => c.id === 't-spawn-1')).toBe(true);
    expect(step1.state.cats.find((c) => c.id === 'bag-cat')?.paperBag).toBe(true);

    // 再点走刚刚钻出的 t-spawn-1：此时 bag-cat 前方射线彻底首次清空，立即探头揭晓颜色！
    const step2 = tapCat(step1.state, 't-spawn-1');
    expect(step2.events.some((e) => e.type === 'paper_bag_revealed')).toBe(true);
    expect(step2.state.cats.find((c) => c.id === 'bag-cat')?.paperBag).toBe(false);
  });
});

describe('模拟激励视频门控、单关复活上限与【复活后盘面必有解】断言', () => {
  it('3 秒模拟广告中途关闭 (abort) 严禁发奖，满 3 秒仅能单次领奖', () => {
    const gate = new RewardedAdGate();
    gate.start('revive_return_two', DEFAULT_AD_DURATION_MS);
    gate.tick(1800);
    expect(gate.canComplete()).toBe(false);

    // 中途关闭严禁发奖
    const aborted = gate.abort();
    expect(aborted.rewarded).toBe(false);
    expect(gate.complete().rewarded).toBe(false);

    // 重新完整观看 3000ms
    gate.start('preunlock_sixth_slot', DEFAULT_AD_DURATION_MS);
    gate.tick(2999);
    expect(gate.complete().rewarded).toBe(false);
    gate.tick(1);
    expect(gate.canComplete()).toBe(true);
    const completed = gate.complete();
    expect(completed.rewarded).toBe(true);
    expect(completed.placement).toBe('preunlock_sixth_slot');
    // 防止重复刷奖
    expect(gate.complete().rewarded).toBe(false);
  });

  it('4/5 预警支持预解锁第 6 垫，Lv.4 首死限免仅生效 1 次，精准吸猫仅差 1 只封箱时动态出现，单关最多复活 2 次', () => {
    const lv4 = getMainLevel(4);
    expect(lv4.firstDeadEndFreeRevive).toBe(true);

    // 用可控盘面精确验证精准吸猫动态出现条件与单关 2 次复活上限
    const base = makeBaseTestLevel();
    base.firstDeadEndFreeRevive = true;
    let st = createGameState(base);

    // 当前箱 b-1 (capacity=2, filled=0) 差 2 只封箱 -> 塞满 5 垫触发第 1 次死局
    for (const id of ['c-1', 'c-2', 'c-3', 's-1', 's-2']) {
      st = tapCat(st, id).state;
    }
    expect(st.status).toBe('lost');

    // 差 2 只封箱时，【精准吸猫】绝不出现，仅出现【退 2 猫回场边 + 本局永开第 6 垫】，且享首次限免
    const optsAtDiff2 = getAvailableReviveOptions(st);
    expect(optsAtDiff2.map((o) => o.type)).toEqual(['return_two']);
    expect(optsAtDiff2[0]!.isFreeOnce).toBe(true);

    // 执行第 1 次复活（消耗限免）
    const rev1 = applyVerifiedRevive(st, 'return_two');
    expect(rev1.changed).toBe(true);
    st = rev1.state;
    expect(st.status).toBe('playing');
    expect(st.maxSlots).toBe(6);
    expect(st.revivesUsed).toBe(1);
    expect(st.freeReviveConsumed).toBe(true);
    expect(isStateSolvable(st)).toBe(true);

    // 先进 1 只大橘使当前箱变为 1/2（仅差 1 只封箱！）
    st = tapCat(st, 'o-1').state;
    expect(st.boxes[0]!.capacity - st.boxes[0]!.filled).toBe(1);

    // 再次塞满至 6/6 触发第 2 次死局
    const remainingNonOrange = st.cats.filter((c) => c.color !== 'orange');
    for (const c of remainingNonOrange) {
      if (st.status !== 'playing') break;
      st = tapCat(st, c.id).state;
    }
    expect(st.status).toBe('lost');

    // 此时当前箱差 1 只封箱，【精准吸猫】动态出现！且不再免费
    const optsAtDiff1 = getAvailableReviveOptions(st);
    expect(optsAtDiff1.map((o) => o.type)).toEqual(['return_two', 'magnet']);
    expect(optsAtDiff1.every((o) => !o.isFreeOnce)).toBe(true);

    // 执行第 2 次复活（选择精准吸猫）
    const rev2 = applyVerifiedRevive(st, 'magnet');
    expect(rev2.changed).toBe(true);
    st = rev2.state;
    expect(st.revivesUsed).toBe(MAX_REVIVES_PER_LEVEL);
    expect(isStateSolvable(st)).toBe(true);

    // 若第 3 次故意制造死局，达到单关复活上限 2 次，不再提供任何复活项！
    const fakeThirdDeadEnd: GameState = {
      ...st,
      status: 'lost',
    };
    expect(getAvailableReviveOptions(fakeThirdDeadEnd)).toEqual([]);
    expect(applyRevive(fakeThirdDeadEnd, 'return_two').changed).toBe(false);

    // 验证 0/5 常规态拒绝预解锁第 6 垫，仅 4/5 预警态允许预解锁
    let warnSt = createGameState(makeBaseTestLevel());
    expect(canPreUnlockSixthSlot(warnSt)).toBe(false);
    const rejectedAtZero = applyPreUnlockSixthSlot(warnSt);
    expect(rejectedAtZero.changed).toBe(false);
    expect(rejectedAtZero.state.maxSlots).toBe(5);

    for (const id of ['c-1', 'c-2', 'c-3', 's-1']) {
      warnSt = tapCat(warnSt, id).state;
    }
    expect(canPreUnlockSixthSlot(warnSt)).toBe(true);
    const unlocked = applyPreUnlockSixthSlot(warnSt);
    expect(unlocked.changed).toBe(true);
    expect(unlocked.state.maxSlots).toBe(6);
  });

  it('全 20 关 + 每日残局实战故意塞满死局后，无论触发第 1 次或第 2 次复活，复活后盘面 100% 必有解', () => {
    const testLevels = [...MAIN_LEVELS, getDailyLevel('2026-11-26')];

    for (const level of testLevels) {
      let state = createGameState(level);

      // 故意优先点击非当前箱花色的无挡猫，迫使盘面进入真实死局
      let guard = 0;
      while (state.status === 'playing' && guard < 80) {
        guard += 1;
        const activeColor = state.boxes[state.activeBoxIndex]?.color;
        const clearCats = state.cats.filter((c) => !c.sleeping);
        // 专挑不匹配当前箱的猫塞猫垫；若全匹配或挡路才点别的
        const wrongCat = clearCats.find((c) => {
          if (c.color === activeColor) return false;
          const res = tapCat(state, c.id);
          return res.changed;
        });
        const fallbackCat = clearCats.find((c) => tapCat(state, c.id).changed);
        const pick = wrongCat ?? fallbackCat;
        if (!pick) break;
        state = tapCat(state, pick.id).state;
      }

      if (state.status === 'lost') {
        const opts1 = getAvailableReviveOptions(state);
        expect(opts1.length).toBeGreaterThanOrEqual(1);

        // 对所有可用复活项（含 return_two 及可能出现的 magnet）逐一验证复活后 A* 必有解！
        for (const opt of opts1) {
          const revived = applyVerifiedRevive(state, opt.type);
          expect(revived.changed).toBe(true);
          const solveCheck = solveStateAStar(revived.state, {
            maxExpandedStates: 25000,
            maxAllowedPeakSlots: revived.state.maxSlots - 1,
          });
          expect(
            solveCheck.solvable,
            `Level ${level.id} should be solvable after 1st revive (${opt.type})`
          ).toBe(true);
        }

        // 继续推进到第 2 次死局并断言第 2 次复活后同样必有解
        let afterRev1 = applyVerifiedRevive(state, 'return_two').state;
        let guard2 = 0;
        while (afterRev1.status === 'playing' && guard2 < 80) {
          guard2 += 1;
          const activeColor = afterRev1.boxes[afterRev1.activeBoxIndex]?.color;
          const wrongCat = afterRev1.cats.find(
            (c) => !c.sleeping && c.color !== activeColor && tapCat(afterRev1, c.id).changed
          );
          const fallbackCat = afterRev1.cats.find(
            (c) => !c.sleeping && tapCat(afterRev1, c.id).changed
          );
          const pick = wrongCat ?? fallbackCat;
          if (!pick) break;
          afterRev1 = tapCat(afterRev1, pick.id).state;
        }

        if (afterRev1.status === 'lost') {
          const opts2 = getAvailableReviveOptions(afterRev1);
          for (const opt of opts2) {
            const revived2 = applyVerifiedRevive(afterRev1, opt.type);
            expect(revived2.changed).toBe(true);
            const solveCheck2 = solveStateAStar(revived2.state, {
              maxExpandedStates: 25000,
              maxAllowedPeakSlots: revived2.state.maxSlots - 1,
            });
            expect(
              solveCheck2.solvable,
              `Level ${level.id} should be solvable after 2nd revive (${opt.type})`
            ).toBe(true);
          }
        }
      }
    }
  });
});

describe('万物长猫容器解锁与本地诊断埋点导出', () => {
  it('随通关进度解锁至少 4 种奇葩容器，且埋点完整记录尝试次数、点不动坐标与死局步序', () => {
    expect(CONTAINER_SKINS.length).toBeGreaterThanOrEqual(5); // 标准纸箱 + 4 种奇葩容器
    expect(isContainerUnlocked('standard_carton', 0)).toBe(true);
    expect(isContainerUnlocked('torn_shoebox', 0)).toBe(false);
    expect(isContainerUnlocked('torn_shoebox', 1)).toBe(true);
    expect(isContainerUnlocked('supermarket_bag', 10)).toBe(true);

    const recorder = new TelemetryRecorder();
    recorder.startAttempt('lv-04');
    recorder.recordBlockedTap({ x: 2, y: 3 });
    recorder.recordDeadEnd(['c-1', 'c-2', 'c-3', 's-1', 's-2']);
    recorder.recordAdAbort();
    recorder.recordRevive('return_two');
    recorder.finishAttempt('won', 14);

    expect(recorder.getAttemptCount('lv-04')).toBe(1);
    const parsed = JSON.parse(recorder.exportJson());
    expect(parsed.attemptsByLevel['lv-04']).toBe(1);
    expect(parsed.records[0].blockedTapCoords).toEqual([{ x: 2, y: 3 }]);
    expect(parsed.records[0].deadEndStepSequences[0]).toHaveLength(5);
    expect(parsed.records[0].adAbortsCount).toBe(1);
    expect(parsed.records[0].outcome).toBe('won');

    // 快速校验 20 关主线全部可被 A* 求解
    for (const lv of MAIN_LEVELS) {
      expect(solveLevelAStar(lv).solvable).toBe(true);
    }
  });

  it('旧内核无 structuredClone 环境下，首关读取、状态求解与埋点持久化均可正常运行', () => {
    const originalStructuredClone = globalThis.structuredClone;
    try {
      (globalThis as unknown as { structuredClone?: unknown }).structuredClone = undefined;
      const lv1 = getMainLevel(1);
      expect(lv1.levelNumber).toBe(1);

      const solved = solveLevelAStar(lv1);
      expect(solved.solvable).toBe(true);

      const recorder = new TelemetryRecorder();
      recorder.startAttempt(lv1.id);
      recorder.recordMoveCount(solved.winningMoves.length);
      const snapshot = recorder.getData();
      expect(snapshot.attemptsByLevel[lv1.id]).toBe(1);
      expect(new TelemetryRecorder(snapshot).getAttemptCount(lv1.id)).toBe(1);
    } finally {
      (globalThis as unknown as { structuredClone: typeof structuredClone }).structuredClone =
        originalStructuredClone;
    }
  });

  it('Lv.10 真实末步回归：4/5 极限反杀连续入箱双封箱，面单印章正确优先命中极限卡点王', () => {
    const lv10 = getMainLevel(10);
    const solved = solveLevelAStar(lv10);
    expect(solved.solvable).toBe(true);

    let st = createGameState(lv10);
    let reachedWarning = false;
    let clutchEscaped = false;
    let lastEvents: ReturnType<typeof tapCat>['events'] = [];

    for (const catId of solved.winningMoves) {
      const res = tapCat(st, catId);
      expect(res.changed).toBe(true);
      st = res.state;
      lastEvents = res.events;

      if (
        !reachedWarning &&
        !clutchEscaped &&
        st.revivesUsed === 0 &&
        st.maxSlots === 5 &&
        (res.events.some((e) => e.type === 'warning_triggered') || isWarningState(st))
      ) {
        reachedWarning = true;
      }
      if (
        reachedWarning &&
        !clutchEscaped &&
        st.revivesUsed === 0 &&
        (st.status === 'playing' || st.status === 'won') &&
        st.slots.length <= 2
      ) {
        clutchEscaped = true;
      }
    }

    expect(st.status).toBe('won');
    expect(reachedWarning).toBe(true);
    expect(clutchEscaped).toBe(true);

    const enteredInLastStep = lastEvents.filter((e) => e.type === 'cat_entered_box');
    const sealedInLastStep = lastEvents.filter((e) => e.type === 'box_sealed');
    expect(enteredInLastStep.length).toBeGreaterThanOrEqual(2);
    expect(sealedInLastStep.length).toBeGreaterThanOrEqual(2);

    // 即使全局零撞击，普通主线极限反杀应优先颁发「极限卡点王」
    const stamp = resolveStampBadge({
      level: lv10,
      moveCount: st.moveCount,
      attemptCount: 1,
      revivesUsed: 0,
      containerSkin: 'standard_carton',
      completedDateText: '2026-11-27',
      blockedCount: 0,
      clutchEscape: clutchEscaped,
      isDaily: false,
    });
    expect(stamp.title).toBe('极限卡点王');
    expect(stamp.subtitle).toBe('CLUTCH MASTER');
  });
});
