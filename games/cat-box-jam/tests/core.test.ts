import { describe, expect, it } from 'vitest';
import {
  applyPreUnlockSixthSlot,
  applyRevive,
  applyVerifiedRevive,
  canEvacuateTrayCats,
  canPreUnlockSixthSlot,
  cloneGameState,
  CONTAINER_SKINS,
  createGameState,
  DEFAULT_AD_DURATION_MS,
  encodeChallengeToken,
  evacuateTrayCats,
  generateStationCode,
  getAvailableReviveOptions,
  getDailyLevel,
  getMainLevel,
  hasDirectBoxMove,
  isContainerUnlocked,
  isStateSolvable,
  isWarningState,
  LEVEL_CHAPTERS,
  MAIN_LEVELS,
  MAX_REVIVES_PER_LEVEL,
  normalizeStationCode,
  parseChallengeToken,
  RewardedAdGate,
  simulateSmartHumanBot,
  solveLevelAStar,
  solveStateAStar,
  tapBufferCat,
  tapCat,
  TelemetryRecorder,
  validateFriendGiftRedemption,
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

    // 测试 5 垫满格「允许继续点进箱」绝境反杀规则：
    // 1) 当盘面仍有可直接飞入当前打开纸箱的同色无挡猫 (o-1/o-2) 时，填满 5 垫不判负！
    let stClutch = createGameState(makeBaseTestLevel());
    for (const id of ['c-1', 'c-2', 'c-3', 's-1', 's-2']) {
      stClutch = tapCat(stClutch, id).state;
    }
    expect(stClutch.slots.length).toBe(5);
    expect(stClutch.status).toBe('playing');

    // 5/5 绝境反杀态下，点异色猫 (w-1) 被拦截并触发 slots_full_need_match，绝不溢出猫垫
    const rejectNonMatch = tapCat(stClutch, 'w-1');
    expect(rejectNonMatch.changed).toBe(false);
    expect(rejectNonMatch.events.some((e) => e.type === 'slots_full_need_match')).toBe(true);
    expect(rejectNonMatch.state.slots.length).toBe(5);

    // 点同色无挡猫 (o-1) 可直飞当前橘猫箱继续打包！
    const clutchIn = tapCat(stClutch, 'o-1');
    expect(clutchIn.changed).toBe(true);
    expect(clutchIn.state.boxes[0]!.filled).toBe(1);
    expect(clutchIn.state.status).toBe('playing');

    // 2) 当 5 垫填满且盘面所有同色猫均被胶带封印无法直进箱时，立即判负！
    const deadLevel = makeBaseTestLevel();
    for (const c of deadLevel.cats) {
      if (c.color === 'orange') c.taped = true;
    }
    let stLoss = createGameState(deadLevel);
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

    // 用可控盘面精确验证精准吸猫动态出现条件与单关 2 次复活上限：
    // 让 w-1 竖向挡住 o-1 与 o-2，确保 5 垫全满且无直进箱猫时立即触发真实死局，且复活后盘面天然可解无需换箱
    const base = makeBaseTestLevel();
    base.firstDeadEndFreeRevive = true;
    const baseO1 = base.cats.find((c) => c.id === 'o-1')!;
    const baseO2 = base.cats.find((c) => c.id === 'o-2')!;
    const baseW1 = base.cats.find((c) => c.id === 'w-1')!;
    baseO1.head = { x: 2, y: 0 };
    baseO1.direction = 'left';
    baseO1.length = 2;
    baseO2.head = { x: 2, y: 1 };
    baseO2.direction = 'left';
    baseO2.length = 2;
    baseW1.head = { x: 1, y: 0 };
    baseW1.direction = 'up';
    baseW1.length = 2;
    let st = createGameState(base);

    // 当前箱 b-1 (capacity=2, filled=0) 差 2 只封箱 -> 塞满 5 垫且 w-1 挡住大橘，触发第 1 次死局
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

    // 点走 w-1 腾路并进 1 只大橘 o-1，使当前箱变为 1/2（仅差 1 只封箱！）
    st = tapCat(st, 'w-1').state;
    st = tapCat(st, 'o-1').state;
    expect(st.boxes[0]!.capacity - st.boxes[0]!.filled).toBe(1);

    // 给 o-2 贴上胶带（无法直进），再次塞满至 6/6 触发第 2 次死局
    const o2 = st.cats.find((c) => c.id === 'o-2');
    if (o2) o2.taped = true;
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

  it('全 6 章代表关 + 每日残局实战故意塞满死局后，可执行复活后盘面 100% 必有解', () => {
    const sampleNumbers = [1, 4, 7, 10, 14, 20, 21, 26, 30, 36, 40, 46, 50, 55, 60];
    const testLevels = [
      ...sampleNumbers.map((n) => getMainLevel(n)),
      getDailyLevel('2026-11-26'),
    ];

    for (const level of testLevels) {
      let state = createGameState(level);

      // 故意优先点击非当前箱花色的无挡猫，迫使盘面进入真实死局
      let guard = 0;
      while (state.status === 'playing' && guard < 80) {
        guard += 1;
        const activeColor = state.boxes[state.activeBoxIndex]?.color;
        const clearCats = state.cats.filter((c) => !c.sleeping && !c.taped);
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

        let rev1State: GameState | null = null;
        for (const opt of opts1) {
          const revived = applyVerifiedRevive(state, opt.type);
          if (!revived.changed) continue;
          if (!rev1State) rev1State = revived.state;
          const solveCheck = solveStateAStar(revived.state, {
            maxExpandedStates: 25000,
            maxAllowedPeakSlots: revived.state.maxSlots,
          });
          expect(
            solveCheck.solvable,
            `Level ${level.id} should be solvable after 1st revive (${opt.type})`
          ).toBe(true);
        }
        expect(rev1State, `Level ${level.id} must have >=1 verified 1st revive`).not.toBeNull();

        // 继续推进到第 2 次死局并断言所有已验证复活项同样必有解
        let afterRev1 = rev1State!;
        let guard2 = 0;
        while (afterRev1.status === 'playing' && guard2 < 80) {
          guard2 += 1;
          const activeColor = afterRev1.boxes[afterRev1.activeBoxIndex]?.color;
          const wrongCat = afterRev1.cats.find(
            (c) =>
              !c.sleeping &&
              !c.taped &&
              c.color !== activeColor &&
              tapCat(afterRev1, c.id).changed
          );
          const fallbackCat = afterRev1.cats.find(
            (c) => !c.sleeping && !c.taped && tapCat(afterRev1, c.id).changed
          );
          const pick = wrongCat ?? fallbackCat;
          if (!pick) break;
          afterRev1 = tapCat(afterRev1, pick.id).state;
        }

        if (afterRev1.status === 'lost') {
          const opts2 = getAvailableReviveOptions(afterRev1);
          let verified2Count = 0;
          for (const opt of opts2) {
            const revived2 = applyVerifiedRevive(afterRev1, opt.type);
            if (!revived2.changed) continue;
            verified2Count += 1;
            const solveCheck2 = solveStateAStar(revived2.state, {
              maxExpandedStates: 25000,
              maxAllowedPeakSlots: revived2.state.maxSlots,
            });
            expect(
              solveCheck2.solvable,
              `Level ${level.id} should be solvable after 2nd revive (${opt.type})`
            ).toBe(true);
          }
          expect(verified2Count).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });
});

describe('V2 60 关新机关（胶带封印猫 / 盲盒传送带）与无后端分享单号校验', () => {
  it('胶带封印猫：未封箱前不可点击，任意封满 1 箱后自动全部撕开并恢复滑出', () => {
    const level = makeBaseTestLevel();
    level.cats[2] = { ...level.cats[2]!, taped: true }; // c-1 (calico) taped
    let st = createGameState(level);

    // 胶带未撕开时点击 c-1 必须被阻断并触发 cat_taped_tapped
    const tapedTap = tapCat(st, 'c-1');
    expect(tapedTap.changed).toBe(false);
    expect(tapedTap.events.some((e) => e.type === 'cat_taped_tapped')).toBe(true);

    // 装满首箱 orange (o-1 + o-2) 触发 box_sealed -> 胶带自动全部撕开！
    st = tapCat(st, 'o-1').state;
    const sealRes = tapCat(st, 'o-2');
    expect(sealRes.events.some((e) => e.type === 'box_sealed')).toBe(true);
    expect(sealRes.events.some((e) => e.type === 'cat_tape_peeled')).toBe(true);
    const c1After = sealRes.state.cats.find((c) => c.id === 'c-1');
    expect(c1After?.taped).toBe(false);

    // 撕开后 c-1 可正常滑出进箱
    const moveRes = tapCat(sealRes.state, 'c-1');
    expect(moveRes.changed).toBe(true);
  });

  it('60 关商业波浪矩阵结构、Lv.21 胶带首秀、Lv.26 盲盒传送带首秀与智能人类模拟 Bot', () => {
    expect(MAIN_LEVELS.length).toBe(60);
    expect(LEVEL_CHAPTERS.length).toBe(6);

    const lv21 = getMainLevel(21);
    expect(lv21.cats.some((c) => Boolean(c.taped))).toBe(true);

    const lv26 = getMainLevel(26);
    expect(lv26.blindConveyor).toBe(true);
    expect(createGameState(lv26).blindConveyor).toBe(true);

    const lv1Smart = simulateSmartHumanBot(getMainLevel(1), 20);
    expect(lv1Smart.winRate).toBeGreaterThanOrEqual(0.8);
  });

  it('无后端互寄单号校验码、防自拆防重拆与同盘面挑战码编解码完全闭环', () => {
    const codeA = generateStationCode('device-alpha');
    const codeB = generateStationCode('device-beta');
    expect(codeA).toMatch(/^MJ-[23456789A-HJ-NP-Z]{4}-[23456789A-HJ-NP-Z]{2}$/);
    expect(codeA).not.toBe(codeB);

    // 大小写与去短横线容错规范化
    expect(normalizeStationCode(codeB.toLowerCase().replace(/-/g, ''))).toBe(codeB);
    // 篡改 1 位必须被校验码拒绝
    const tampered = `${codeB.slice(0, -1)}${codeB.endsWith('2') ? '3' : '2'}`;
    expect(normalizeStationCode(tampered)).toBeNull();

    // 防自拆
    const selfRes = validateFriendGiftRedemption(codeA, codeA, []);
    expect(selfRes.ok).toBe(false);
    if (!selfRes.ok) expect(selfRes.reason).toBe('self_code');

    // 正常拆好友单号 & 防重拆
    const okRes = validateFriendGiftRedemption(codeB, codeA, []);
    expect(okRes.ok).toBe(true);
    const dupRes = validateFriendGiftRedemption(codeB, codeA, [codeB]);
    expect(dupRes.ok).toBe(false);
    if (!dupRes.ok) expect(dupRes.reason).toBe('already_claimed');

    // 挑战码双向编解码（主线挑衅 + 求助 + 每日残局）
    const t1 = encodeChallengeToken({ kind: 'main', levelNumber: 26, mode: 'versus', targetMoves: 22 });
    expect(t1).toBe('L26-22');
    expect(parseChallengeToken(t1)).toEqual({
      kind: 'main',
      levelNumber: 26,
      mode: 'versus',
      targetMoves: 22,
    });
    expect(parseChallengeToken('L14-help')).toEqual({
      kind: 'main',
      levelNumber: 14,
      mode: 'help',
      targetMoves: undefined,
    });
    expect(parseChallengeToken('D20261130-19')).toEqual({
      kind: 'daily',
      dateSeed: '2026-11-30',
      mode: 'versus',
      targetMoves: 19,
    });
    // 非法日历日期必须拒绝，防止伪造无限每日残局首胜奖励
    expect(parseChallengeToken('D20261301-help')).toBeNull();
    expect(parseChallengeToken('D20260230-help')).toBeNull();
  });
});

describe('万物长猫容器解锁与本地诊断埋点导出', () => {
  it('随通关进度解锁至少 4 种奇葩容器，且埋点完整记录尝试次数、点不动坐标与死局步序', () => {
    expect(CONTAINER_SKINS.length).toBeGreaterThanOrEqual(5); // 标准纸箱 + 4 种奇葩容器
    expect(isContainerUnlocked('standard_carton', 0)).toBe(true);
    expect(isContainerUnlocked('torn_shoebox', 0)).toBe(false);
    expect(isContainerUnlocked('torn_shoebox', 1)).toBe(true);
    expect(isContainerUnlocked('supermarket_bag', 10)).toBe(false);
    expect(isContainerUnlocked('supermarket_bag', 25)).toBe(true);
    expect(isContainerUnlocked('air_fryer', 0, ['air_fryer'])).toBe(true);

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

    // 快速校验 60 关主线全部可被 A* 求解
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

  it('4/5 极限反杀连续入箱双封箱回归，面单印章正确优先命中极限卡点王', () => {
    const level = makeBaseTestLevel();
    let st = createGameState(level);
    let reachedWarning = false;
    let clutchEscaped = false;

    // 先送 3 只三花 + 1 只暹罗进猫垫到达 4/5 预警态
    for (const id of ['c-1', 'c-2', 'c-3', 's-1']) {
      const res = tapCat(st, id);
      st = res.state;
      if (isWarningState(st)) reachedWarning = true;
    }
    expect(reachedWarning).toBe(true);

    // 封满首箱 orange (o-1 + o-2) -> 连锁清空三花箱 + 吸走 s-1 -> 槽位归 0 达成极限反杀！
    st = tapCat(st, 'o-1').state;
    const chainRes = tapCat(st, 'o-2');
    st = chainRes.state;
    if (st.slots.length <= 2) clutchEscaped = true;

    const enteredInChain = chainRes.events.filter((e) => e.type === 'cat_entered_box');
    const sealedInChain = chainRes.events.filter((e) => e.type === 'box_sealed');
    expect(enteredInChain.length).toBeGreaterThanOrEqual(4);
    expect(sealedInChain.length).toBe(2);
    expect(clutchEscaped).toBe(true);

    // 即使全局零撞击，普通主线极限反杀应优先颁发「极限卡点王」
    const stamp = resolveStampBadge({
      level,
      moveCount: st.moveCount,
      attemptCount: 1,
      revivesUsed: 0,
      containerSkin: 'standard_carton',
      completedDateText: '2026-11-30',
      blockedCount: 0,
      clutchEscape: clutchEscaped,
      isDaily: false,
    });
    expect(stamp.title).toBe('极限卡点王');
    expect(stamp.subtitle).toBe('CLUTCH MASTER');
  });

  it('回归：磁铁救场在死锁盘面拒绝放行、且严格禁吸 paperBag 与 tunnels.queue 隐藏猫', () => {
    const lv = makeBaseTestLevel();
    const st = createGameState(lv);
    // 构造死局态：箱子差 1 只 orange，但场上唯一剩下的 orange 在纸袋中，另有一只 orange 在隧道队列中
    const deadHidden: GameState = {
      ...cloneGameState(st),
      status: 'lost',
      boxes: [
        { id: 'b-1', color: 'orange', capacity: 2, filled: 1, sealed: false },
        { id: 'b-2', color: 'calico', capacity: 2, filled: 0, sealed: false },
      ],
      activeBoxIndex: 0,
      slots: [
        { id: 's1', color: 'calico', length: 2 },
        { id: 's2', color: 'calico', length: 2 },
        { id: 's3', color: 'siamese', length: 2 },
        { id: 's4', color: 'siamese', length: 2 },
        { id: 's5', color: 'void', length: 2 },
      ],
      cats: [
        {
          id: 'bag-orange',
          color: 'orange',
          head: { x: 2, y: 2 },
          direction: 'right',
          length: 2,
          sleeping: false,
          paperBag: true,
        },
        {
          id: 'blocker',
          color: 'void',
          head: { x: 4, y: 2 },
          direction: 'up',
          length: 2,
          sleeping: false,
          paperBag: false,
        },
      ],
      tunnels: [
        {
          id: 't-1',
          pos: { x: 0, y: 4 },
          direction: 'right',
          queue: [{ id: 'tc-orange', color: 'orange', length: 2 }],
        },
      ],
    };

    // 前置校验：仅有纸袋隐藏猫与隧道未出洞猫时，绝不能暴露 magnet 选项且 applyRevive 必须拒绝
    const opts = getAvailableReviveOptions(deadHidden);
    expect(opts.some((o) => o.type === 'magnet')).toBe(false);
    expect(applyRevive(deadHidden, 'magnet').changed).toBe(false);

    // 撕开纸袋成为明牌后，magnet 立刻可见
    const deadVisible = cloneGameState(deadHidden);
    deadVisible.cats[0]!.paperBag = false;
    expect(getAvailableReviveOptions(deadVisible).some((o) => o.type === 'magnet')).toBe(true);

    // 若盘面存在拓扑死锁无解，applyVerifiedRevive 必须返回 changed=false 绝不放行死盘
    const deadlockedState = cloneGameState(deadVisible);
    deadlockedState.cats.push(
      {
        id: 'lock-a',
        color: 'void',
        length: 2,
        direction: 'right',
        head: { x: 2, y: 0 },
        sleeping: false,
        paperBag: false,
      },
      {
        id: 'lock-b',
        color: 'void',
        length: 2,
        direction: 'left',
        head: { x: 3, y: 0 },
        sleeping: false,
        paperBag: false,
      }
    );
    deadlockedState.boxes.push({
      id: 'b-lock',
      color: 'void',
      capacity: 2,
      filled: 0,
      sealed: false,
    });
    deadlockedState.totalCatsCount += 2;
    expect(applyVerifiedRevive(deadlockedState, 'magnet').changed).toBe(false);
  });

  it('v3.0 主动道具「移出 2 猫」bufferSlots 硬规则与 A* 求解器一等支持', () => {
    const lv = makeBaseTestLevel();
    let st = createGameState(lv);

    // 空猫垫时不能移出
    expect(canEvacuateTrayCats(st)).toBe(false);

    // 先送 2 只三花猫进暂存垫
    st = tapCat(st, 'c-1').state;
    st = tapCat(st, 'c-2').state;
    expect(st.slots.length).toBe(2);
    expect(canEvacuateTrayCats(st)).toBe(true);

    // 执行移出 2 猫 -> 进入 bufferSlots，单局限 1 次且非空不可叠加
    const ev = evacuateTrayCats(st, 2);
    expect(ev.changed).toBe(true);
    st = ev.state;
    expect(st.slots.length).toBe(0);
    expect(st.bufferSlots.length).toBe(2);
    expect(canEvacuateTrayCats(st)).toBe(false);

    // 异色点按缓冲槽轻震拒绝（当前打开的是 orange 箱，缓冲槽是 calico）
    const rej = tapBufferCat(st, 0);
    expect(rej.changed).toBe(false);
    expect(rej.events[0]?.type).toBe('buffer_cat_rejected');

    // 封满 orange 首箱推进到 calico 箱 -> 缓冲槽里的三花猫绝不自动吸入纸箱！
    st = tapCat(st, 'o-1').state;
    st = tapCat(st, 'o-2').state;
    expect(st.boxes[st.activeBoxIndex]?.color).toBe('calico');
    expect(st.bufferSlots.length).toBe(2);

    // 即使 5 垫满格，只要 bufferSlots 中有当前箱同色猫，hasDirectBoxMove 必须返回 true 防止误判死局
    const fullWithBuf = cloneGameState(st);
    fullWithBuf.slots = [
      { id: 'x1', color: 'siamese', length: 2 },
      { id: 'x2', color: 'siamese', length: 2 },
      { id: 'x3', color: 'void', length: 2 },
      { id: 'x4', color: 'void', length: 2 },
      { id: 'x5', color: 'orange', length: 2 },
    ];
    expect(hasDirectBoxMove(fullWithBuf)).toBe(true);

    // A* 求解器一等支持 bufferSlots：能搜出含 buffer:<catId> 的通关路径
    const solved = solveStateAStar(st, { maxAllowedPeakSlots: 5 });
    expect(solved.solvable).toBe(true);
    expect(solved.winningMoves.some((m) => m.startsWith('buffer:'))).toBe(true);

    // 手动点按缓冲槽同色猫直飞入箱
    const tapBuf = tapBufferCat(st, 0);
    expect(tapBuf.changed).toBe(true);
    expect(tapBuf.state.bufferSlots.length).toBe(1);
    expect(tapBuf.state.boxes[tapBuf.state.activeBoxIndex]?.filled).toBe(1);
  });
});
