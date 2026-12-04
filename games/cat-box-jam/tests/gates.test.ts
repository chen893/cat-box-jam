import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  CHECKIN_DAY_REWARDS,
  CONTAINER_SKINS,
  getCatHeartsRequired,
  getDailyLevel,
  getMainFirstClearFishReward,
  getTotalHeartsToMaxAllCats,
  HEART_MILESTONE_REWARDS,
  LOUNGE_CATS,
  MAIN_LEVELS,
  PROGRESS_MILESTONE_CHESTS,
} from '@cat-box-jam/core';
import {
  GAME_COPY,
  GameSessionController,
  MemoryStorageAdapter,
  WEB_PLATFORM_POLICY,
} from '@cat-box-jam/session';

describe('结构化自动门禁（经济、文案槽位、枚举完备性、每日防重、防扣空/防刷新洗白）', () => {
  it('经济收支比门禁：总保底产出 / 全图鉴满心总消耗落在 [1.0, 1.5]，且满心里程碑覆盖全 15 只猫', () => {
    const totalSink = getTotalHeartsToMaxAllCats();
    expect(totalSink).toBe(59);

    const initialTreats = 1;
    const mainClearsInflow = MAIN_LEVELS.reduce(
      (sum, lv) => sum + getMainFirstClearFishReward(lv.tier),
      0
    );
    const chestInflow = PROGRESS_MILESTONE_CHESTS.reduce(
      (sum, c) => sum + c.fishTreats,
      0
    );
    const checkInInflow = CHECKIN_DAY_REWARDS.reduce(
      (sum, d) => sum + d.fishTreats,
      0
    );
    const heartMilestoneInflow = HEART_MILESTONE_REWARDS.reduce(
      (sum, m) => sum + m.fishTreats,
      0
    );

    const guaranteedInflow =
      initialTreats +
      mainClearsInflow +
      chestInflow +
      checkInInflow +
      heartMilestoneInflow;

    const ratio = guaranteedInflow / totalSink;
    expect(ratio).toBeGreaterThanOrEqual(1.0);
    expect(ratio).toBeLessThanOrEqual(1.5);

    const maxMilestone = HEART_MILESTONE_REWARDS[HEART_MILESTONE_REWARDS.length - 1];
    expect(maxMilestone?.requiredMaxedCats).toBe(LOUNGE_CATS.length);
  });

  it('文案注册表与槽位预算门禁：零后台报错腔、零 AI 违禁词、零 Emoji、按钮长度受控', () => {
    const bannedPatterns = [
      /当前盘面/,
      /暂不可/,
      /请稍后重试/,
      /可兑现/,
      /特邀云吸猫/,
      /今日每日/,
      /主子/,
      /站长口供/,
      /步数|几步/,
      /PURR-FECT/i,
      /CLUTCH MASTER/i,
      /[\p{Extended_Pictographic}\u2600-\u27BF]/u,
    ];

    const allStaticStrings: Array<[string, string]> = [];
    for (const [k, v] of Object.entries(GAME_COPY)) {
      if (typeof v === 'string') {
        allStaticStrings.push([k, v]);
      } else if (typeof v === 'function') {
        allStaticStrings.push([k, (v as (arg: number) => string)(5)]);
      }
    }

    for (const [key, val] of allStaticStrings) {
      expect(val.trim().length, `GAME_COPY.${key} must be non-empty`).toBeGreaterThan(0);
      for (const re of bannedPatterns) {
        expect(
          re.test(val),
          `GAME_COPY.${key} ("${val}") matched banned pattern ${re}`
        ).toBe(false);
      }
    }

    // 导航与核心道具按钮严格控制在 4 字以内
    for (const shortKey of [
      'navLevels',
      'navDaily',
      'navContainers',
      'navPetRoom',
      'propUndo',
      'propHint',
    ] as const) {
      expect(GAME_COPY[shortKey].length).toBeLessThanOrEqual(4);
    }
  });

  it('枚举完备性门禁：7 款容器皮肤与 15 只猫咪均具备纯单机解锁路径与有效配置', () => {
    expect(CONTAINER_SKINS.length).toBe(7);
    const validSoundStyles = new Set([
      'tape',
      'shoebox_lid',
      'keycap_clack',
      'fryer_ding',
      'bag_rustle',
    ]);
    for (const skin of CONTAINER_SKINS) {
      expect(skin.name.trim().length).toBeGreaterThan(0);
      expect(validSoundStyles.has(skin.sealSoundStyle)).toBe(true);
    }

    expect(LOUNGE_CATS.length).toBe(15);
    for (const cat of LOUNGE_CATS) {
      expect(cat.name.trim().length).toBeGreaterThan(0);
      const req = getCatHeartsRequired(cat.id);
      expect(req).toBeGreaterThanOrEqual(3);
      expect(req).toBeLessThanOrEqual(5);
    }
  });

  it('日期跨月、跨年和跨闰日时，每 12 天使用同一组 12 个不同的盘面', () => {
    const period = 12;
    for (const startDate of ['2026-11-14', '2026-12-19', '2028-02-18']) {
      const date = new Date(`${startDate}T00:00:00.000Z`);
      const signatures: string[] = [];
      for (let offset = 0; offset < period * 3; offset++) {
        const seed = date.toISOString().slice(0, 10);
        const { cols, rows, cats, boxes } = getDailyLevel(seed);
        signatures.push(JSON.stringify({
          cols,
          rows,
          cats: cats.map(({ color, length, direction, head, timid }) =>
            [color, length, direction, head.x, head.y, Boolean(timid)].join(',')
          ).sort(),
          boxes: boxes.map(({ color, capacity }) => [color, capacity]),
        }));
        date.setUTCDate(date.getUTCDate() + 1);
      }
      expect(new Set(signatures.slice(0, period)).size).toBe(period);
      expect(signatures.slice(period)).toEqual(signatures.slice(0, period * 2));
    }
    expect(() => getDailyLevel('2027-02-29')).toThrow(RangeError);
  });

  it('防刷防扣空门禁：重玩旧关 fishTreatsEarned===null、满心猫拒扣鱼干、死局刷新不洗白连胜', async () => {
    const storage = new MemoryStorageAdapter();
    const session = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await session.init();

    const playMoves = (s: GameSessionController, tBase: number) => {
      const moves = s.getWinningMoves();
      for (let i = 0; i < moves.length; i++) {
        const mv = moves[i]!;
        if (mv.type === 'box') s.openCandidateBox(mv.candidateIndex, tBase + i * 20);
        else s.tapCatDirect(mv.catId, tBase + i * 20);
      }
    };

    // 1) 首通 Lv.1 实得 > 0，重刷 Lv.1 必须返回 null（禁止渲染 +0）
    playMoves(session, 1000);
    expect(session.getLastVictorySnapshot()?.fishTreatsEarned).toBeGreaterThan(0);

    session.loadMainLevel(1);
    playMoves(session, 2000);
    expect(session.getLastVictorySnapshot()?.fishTreatsEarned).toBeNull();

    // 2) 满心猫拒扣小鱼干（先给足小鱼干再喂满大橘）
    session.loadMainLevel(2);
    playMoves(session, 3000);
    session.loadMainLevel(3);
    playMoves(session, 4000);
    const req = getCatHeartsRequired('orange_tabby');
    for (let i = 0; i < req; i++) {
      expect((await session.feedCatWithFishTreat('orange_tabby')).consumed).toBe(true);
    }
    const beforeExtraFeed = session.getFishTreats();
    expect(beforeExtraFeed).toBeGreaterThan(0);
    const overFeed = await session.feedCatWithFishTreat('orange_tabby');
    expect(overFeed.consumed).toBe(false);
    expect(overFeed.reason).toBe('already_maxed');
    expect(session.getFishTreats()).toBe(beforeExtraFeed);

    // 3) 死局刷新恢复：在前沿关 Lv.4 触发死局后落盘，重载实例必须恢复 status === 'lost' 而非洗白重开
    session.loadMainLevel(4, { preserveStreak: true });
    for (let step = 0; step < 30; step++) {
      const st = session.getState();
      if (st.status !== 'playing') break;
      if (st.docks.length < st.maxDocks && st.candidates.length > 0) {
        session.openCandidateBox(st.candidates.length - 1, 5000 + step * 50);
        continue;
      }
      let moved = false;
      for (const c of st.cats) {
        const res = session.tapCatDirect(c.id, 5000 + step * 50);
        if (!res.ignored && res.events.some((e) => e.type === 'cat_entered_box')) {
          moved = true;
          break;
        }
      }
      if (!moved) break;
    }
    expect(session.getState().status).toBe('lost');
    await session.flushPersist();
    const reloaded = new GameSessionController({
      storage,
      policy: WEB_PLATFORM_POLICY,
    });
    await reloaded.init();
    expect(reloaded.getState().status).toBe('lost');
    expect(reloaded.getPendingTerminalModal()?.kind).toBe('lost');
  });

  it('微信单机备案零隐私接口门禁：源码与构建静态门禁严禁调用全部 12 项个人信息 API 及埋点接口', async () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const scriptUrl = pathToFileURL(
      path.join(repoRoot, 'scripts/check-production-dist.mjs')
    ).href;
    const gateModule = (await import(scriptUrl)) as {
      WECHAT_FORBIDDEN_PRIVACY_APIS: readonly string[];
      verifyProductionDist: (target: string, distRoot?: string) => void;
    };

    const expectedPrivacyApis = [
      'saveImageToPhotosAlbum',
      'getUserInfo',
      'getUserProfile',
      'createUserInfoButton',
      'getFriendCloudStorage',
      'setUserCloudStorage',
      'setClipboardData',
      'getClipboardData',
      'chooseImage',
      'chooseMedia',
      'getLocation',
      'getFuzzyLocation',
    ];
    expect([...gateModule.WECHAT_FORBIDDEN_PRIVACY_APIS]).toEqual(expectedPrivacyApis);

    const wechatSrcDir = path.join(repoRoot, 'apps/wechat-game/src');
    for (const file of fs.readdirSync(wechatSrcDir)) {
      if (!file.endsWith('.ts')) continue;
      const sourceText = fs.readFileSync(path.join(wechatSrcDir, file), 'utf8');
      for (const api of expectedPrivacyApis) {
        expect(
          sourceText.includes(api),
          `apps/wechat-game/src/${file} must not reference privacy API ${api}`
        ).toBe(false);
      }
      expect(
        sourceText.includes('reportEvent'),
        `apps/wechat-game/src/${file} must not reference reportEvent`
      ).toBe(false);
    }

    const tmpDistRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'cbj-wx-gate-'));
    try {
      const wxDir = path.join(tmpDistRoot, 'wechat-game');
      fs.mkdirSync(wxDir, { recursive: true });
      fs.writeFileSync(path.join(wxDir, 'game.json'), '{"deviceOrientation":"portrait"}');
      fs.writeFileSync(path.join(wxDir, 'project.config.json'), '{"appid":"wx123"}');
      fs.writeFileSync(
        path.join(wxDir, 'game.js'),
        '"use strict"; wx.showShareImageMenu({ path: "tmp.png" }); wx.previewImage({ urls: ["tmp.png"] });'
      );

      expect(() =>
        gateModule.verifyProductionDist('wechat-game', tmpDistRoot)
      ).not.toThrow();

      for (const api of expectedPrivacyApis) {
        fs.writeFileSync(path.join(wxDir, 'game.js'), `"use strict"; wx.${api}({});`);
        expect(() =>
          gateModule.verifyProductionDist('wechat-game', tmpDistRoot)
        ).toThrow(api);
      }

      fs.writeFileSync(path.join(wxDir, 'game.js'), '"use strict"; wx.reportEvent("x", {});');
      expect(() =>
        gateModule.verifyProductionDist('wechat-game', tmpDistRoot)
      ).toThrow('reportEvent');
    } finally {
      fs.rmSync(tmpDistRoot, { recursive: true, force: true });
    }
  });

  it('原生系统黑窗与跳行内联提示门禁：H5 零 title 悬浮框与跳行 Toast，微信零 showToast，撸猫房零说明条', () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
    const bannedInlineToastIds = [
      'pet-affection-caption',
      'pet-room-toast',
      'hub-inline-toast',
      'deadend-share-toast',
      'victory-share-toast',
      'levels-inline-toast',
      'checkin-toast',
      'cat-poster-toast',
    ];

    const h5Html = fs.readFileSync(path.join(repoRoot, 'apps/h5/index.html'), 'utf8');
    expect(/\btitle\s*=/.test(h5Html)).toBe(false);
    for (const id of bannedInlineToastIds) {
      expect(h5Html.includes(id), `apps/h5/index.html must not contain ${id}`).toBe(false);
    }

    const checkH5Dir = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          checkH5Dir(full);
          continue;
        }
        if (!entry.name.endsWith('.ts') && !entry.name.endsWith('.css')) continue;
        const text = fs.readFileSync(full, 'utf8');
        expect(/\btitle\s*=/.test(text), `${full} must not contain title=`).toBe(false);
        expect(/\.title\s*=/.test(text), `${full} must not assign .title`).toBe(false);
        for (const id of bannedInlineToastIds) {
          expect(text.includes(id), `${full} must not contain ${id}`).toBe(false);
        }
      }
    };
    checkH5Dir(path.join(repoRoot, 'apps/h5/src'));

    const wxSrcDir = path.join(repoRoot, 'apps/wechat-game/src');
    for (const entry of fs.readdirSync(wxSrcDir)) {
      if (!entry.endsWith('.ts')) continue;
      const text = fs.readFileSync(path.join(wxSrcDir, entry), 'utf8');
      expect(
        /\.showToast\b/.test(text),
        `apps/wechat-game/src/${entry} must not call .showToast`
      ).toBe(false);
      expect(text.includes('pet-affection-caption')).toBe(false);
      expect(text.includes('pet-room-toast')).toBe(false);
      expect(text.includes('affectionCaption')).toBe(false);
    }
  });
});
