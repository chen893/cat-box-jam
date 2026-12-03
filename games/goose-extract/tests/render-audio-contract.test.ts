import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  ALL_ITEM_IDS,
  createBusAlleyMap,
  createDesertDepotMap,
  createFreightYardMap,
  createSnowOutpostMap,
  type FeatherColorId,
  type HelmetStyleId,
  type MapDef,
  type MapId,
  type SimEvent,
} from '@goose-extract/core';
import {
  GooseAudioEngine,
  GooseSoundEngine,
  type AudioPlatformAdapter,
  type BgmMode,
  type MusicTrackHandle,
  type SoundMediaUrls,
} from '@goose-extract/audio';
import {
  ALL_UI_ICON_KINDS,
  createGroundMapTexture,
  createPixelTextureBank,
  createStaticWorldAtlas,
  getItemIconCanvas,
  getItemIconDataUrl,
  getUiIconCanvas,
  getUiIconDataUrl,
  GooseRenderer,
  PIXEL_MAG_FILTER,
  PIXEL_MIN_FILTER,
  setDefaultCanvasFactory,
  type AimGuideOptions,
  type OffscreenCanvasLike,
  type TouchAimGuideState,
} from '@goose-extract/render';
import {
  buildCompanionGoslingMesh,
  buildDoorRig,
  buildEnemyRig,
  buildExplosiveBarrelGeometry,
  buildGrenadeGeometry,
  buildHideoutStations,
  buildPlayerGooseRig,
  buildRoofRigs,
  buildStaticWorld,
  buildUnifiedContainerGeometries,
  CONTAINER_VISUAL_SPECS,
} from '../packages/render/src/models.ts';
import {
  computeStormLighting,
  STORM_HEMI_INTENSITY_FACTOR,
  STORM_HEMI_INTENSITY_FLOOR,
  STORM_SUN_INTENSITY_FACTOR,
  STORM_SUN_INTENSITY_FLOOR,
} from '../packages/render/src/renderer.ts';
import type { BufferGeometry, Mesh, MeshStandardMaterial, Object3D } from 'three';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const RENDER_SRC_DIR = join(ROOT, 'packages', 'render', 'src');
const AUDIO_SRC_DIR = join(ROOT, 'packages', 'audio', 'src');

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

// ============================================================================
// Mock AudioContext (Zero DOM / Zero StereoPannerNode for WeChat Contract)
// ============================================================================

interface RecordedOsc {
  type: OscillatorType;
  startAt: number;
  stopAt: number;
  freqs: Array<{ value: number; time: number }>;
}

interface RecordedFilter {
  type: BiquadFilterType;
  freqs: Array<{ value: number; time: number }>;
  qs: Array<{ value: number; time: number }>;
}

function makeAudioParam(records?: Array<{ value: number; time: number }>) {
  return {
    value: 0,
    setValueAtTime(value: number, time: number) {
      this.value = value;
      records?.push({ value, time });
    },
    linearRampToValueAtTime(value: number, time: number) {
      this.value = value;
      records?.push({ value, time });
    },
    exponentialRampToValueAtTime(value: number, time: number) {
      this.value = value;
      records?.push({ value, time });
    },
    setTargetAtTime(value: number, time: number) {
      this.value = value;
      records?.push({ value, time });
    },
    cancelScheduledValues() {},
  };
}

function createMockAudioContext(options: { withStereoPanner?: boolean } = {}) {
  const oscs: RecordedOsc[] = [];
  const filters: RecordedFilter[] = [];
  let bufferSourceCount = 0;
  let state: AudioContextState = 'running';
  let currentTime = 1.5;
  let suspendCalls = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  const baseNode = () => ({
    connect() {},
    disconnect() {},
  });

  const ctx = {
    sampleRate: 44100,
    get currentTime() {
      return currentTime;
    },
    set currentTime(t: number) {
      currentTime = t;
    },
    get state() {
      return state;
    },
    destination: baseNode(),
    createGain() {
      return {
        ...baseNode(),
        gain: makeAudioParam(),
      };
    },
    createDynamicsCompressor() {
      return {
        ...baseNode(),
        threshold: makeAudioParam(),
        knee: makeAudioParam(),
        ratio: makeAudioParam(),
        attack: makeAudioParam(),
        release: makeAudioParam(),
      };
    },
    createBiquadFilter() {
      const rec: RecordedFilter = { type: 'lowpass', freqs: [], qs: [] };
      filters.push(rec);
      return {
        ...baseNode(),
        get type() {
          return rec.type;
        },
        set type(t: BiquadFilterType) {
          rec.type = t;
        },
        frequency: makeAudioParam(rec.freqs),
        Q: makeAudioParam(rec.qs),
      };
    },
    createOscillator() {
      const rec: RecordedOsc = { type: 'sine', startAt: -1, stopAt: -1, freqs: [] };
      oscs.push(rec);
      return {
        ...baseNode(),
        get type() {
          return rec.type;
        },
        set type(t: OscillatorType) {
          rec.type = t;
        },
        frequency: makeAudioParam(rec.freqs),
        start(when = 0) {
          rec.startAt = when;
        },
        stop(when = 0) {
          rec.stopAt = when;
        },
      };
    },
    createBuffer(channels: number, length: number, sampleRate: number) {
      const data = new Float32Array(length);
      return {
        numberOfChannels: channels,
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData() {
          return data;
        },
      };
    },
    createBufferSource() {
      bufferSourceCount += 1;
      return {
        ...baseNode(),
        buffer: null,
        playbackRate: makeAudioParam(),
        start() {},
        stop() {},
      };
    },
    suspend() {
      suspendCalls += 1;
      state = 'suspended';
      return Promise.resolve();
    },
    resume() {
      resumeCalls += 1;
      state = 'running';
      return Promise.resolve();
    },
    close() {
      closeCalls += 1;
      state = 'closed';
      return Promise.resolve();
    },
  } as Record<string, unknown>;

  if (options.withStereoPanner) {
    ctx.createStereoPanner = () => ({
      ...baseNode(),
      pan: makeAudioParam(),
    });
  }

  return {
    ctx: ctx as unknown as AudioContext,
    oscs,
    filters,
    getStats: () => ({
      bufferSourceCount,
      suspendCalls,
      resumeCalls,
      closeCalls,
      state,
    }),
    advanceTime: (sec: number) => {
      currentTime += sec;
    },
  };
}

// ============================================================================
// Mock Zero-DOM 2D Canvas Factory
// ============================================================================

interface MockCanvasRecord {
  width: number;
  height: number;
  fillRectCalls: number;
  fillCalls: number;
  weightedR: number;
  weightedG: number;
  weightedB: number;
  totalArea: number;
}

function parseCssColorRgb(style: unknown): [number, number, number, number] | null {
  if (typeof style !== 'string') return null;
  const s = style.trim();
  if (s.startsWith('#') && s.length === 7) {
    const n = parseInt(s.slice(1), 16);
    if (Number.isNaN(n)) return null;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgbMatch = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
  if (rgbMatch) {
    return [
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3]),
      rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1,
    ];
  }
  return null;
}

function createMockOffscreenFactory() {
  const created: MockCanvasRecord[] = [];

  const factory = (width: number, height: number): OffscreenCanvasLike => {
    const rec: MockCanvasRecord = {
      width,
      height,
      fillRectCalls: 0,
      fillCalls: 0,
      weightedR: 0,
      weightedG: 0,
      weightedB: 0,
      totalArea: 0,
    };
    created.push(rec);

    const mockCtx = {
      imageSmoothingEnabled: true,
      fillStyle: '',
      clearRect() {},
      fillRect(_x: number, _y: number, w: number, h: number) {
        rec.fillRectCalls += 1;
        const parsed = parseCssColorRgb(this.fillStyle);
        if (parsed && w > 0 && h > 0) {
          const area = w * h * parsed[3];
          rec.weightedR += parsed[0] * area;
          rec.weightedG += parsed[1] * area;
          rec.weightedB += parsed[2] * area;
          rec.totalArea += area;
        }
      },
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      closePath() {},
      arc() {},
      fill() {
        rec.fillCalls += 1;
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
    } as unknown as CanvasRenderingContext2D;

    return {
      get width() {
        return rec.width;
      },
      set width(v: number) {
        rec.width = v;
      },
      get height() {
        return rec.height;
      },
      set height(v: number) {
        rec.height = v;
      },
      getContext(id: '2d') {
        return id === '2d' ? mockCtx : null;
      },
      toDataURL(type = 'image/png') {
        return `data:${type};mock,${rec.width}x${rec.height},${rec.fillRectCalls}`;
      },
    };
  };

  return { factory, created };
}

function makeStubMap(modeOrId: 'hideout' | 'raid' | MapId): MapDef {
  const id: MapId =
    modeOrId === 'hideout'
      ? 'hideout_yard'
      : modeOrId === 'raid'
        ? 'bus_alley'
        : modeOrId;
  const mode = id === 'hideout_yard' ? 'hideout' : 'raid';
  const width = id === 'hideout_yard' ? 14 : id === 'bus_alley' ? 54 : 88;
  const depth = id === 'hideout_yard' ? 10 : id === 'bus_alley' ? 42 : 64;
  return {
    id,
    mode,
    width,
    depth,
    tileSize: 1.5,
    playerSpawn: { x: 0, z: 0 },
    obstacles: [
      {
        id: 'wall_sample',
        kind: 'brick_wall',
        material: 'brick',
        x: 0,
        z: -4,
        halfW: 5,
        halfD: 0.4,
        height: 2.2,
        blocksSight: true,
        blocksBullet: true,
        blocksMove: true,
      },
      {
        id: 'pine_sample',
        kind: 'pine_tree',
        material: 'wood',
        x: 3,
        z: 2,
        halfW: 0.8,
        halfD: 0.8,
        height: 3.2,
        blocksSight: true,
        blocksBullet: true,
        blocksMove: true,
      },
    ],
    doors: [],
    roofZones: [],
    containers: [
      {
        id: 'crate_1',
        kind: 'wood_crate',
        label: '木货箱',
        x: -2,
        z: 1,
        yaw: 0,
        openedOnce: false,
        lidOpenAnim: 0,
        slots: [],
      },
    ],
    extractionZones: [],
    stations:
      mode === 'hideout'
        ? [
            { id: 'st_stash', kind: 'stash', label: '仓库箱', actionLabel: '仓库', x: -3.2, z: 0.3, radius: 2.3 },
            { id: 'st_bench', kind: 'workbench', label: '工作台', actionLabel: '整备', x: 3.6, z: -2.4, radius: 2.3 },
            { id: 'st_gate', kind: 'deploy_gate', label: '出发门', actionLabel: '出发', x: 0, z: -4.1, radius: 2.4 },
            { id: 'st_mirror', kind: 'mirror', label: '小镜子', actionLabel: '换装', x: 4.3, z: 2.2, radius: 2.2 },
          ]
        : [],
    initialEnemies: [],
    getSurfaceAt(x: number, z: number) {
      if (Math.abs(z) < 2) return 'asphalt';
      if (x < -3) return 'dirt';
      return 'grass';
    },
  };
}

// ============================================================================
// 1. Audio Cross-Platform & Sound Upgrade Contract
// ============================================================================

describe('GooseAudioEngine zero-DOM & SFX upgrades contract', () => {
  it('initializes with custom mock AudioPlatformAdapter without StereoPannerNode and handles all new events', () => {
    const mock = createMockAudioContext({ withStereoPanner: false });
    let visCb: ((hidden: boolean) => void) | null = null;
    let interruptCb: ((interrupted: boolean) => void) | null = null;
    let visUnsubbed = false;
    let interruptUnsubbed = false;

    const platform: AudioPlatformAdapter = {
      createAudioContext: () => mock.ctx,
      onVisibilityChange: (cb) => {
        visCb = cb;
        return () => {
          visUnsubbed = true;
        };
      },
      onAudioInterruption: (cb) => {
        interruptCb = cb;
        return () => {
          interruptUnsubbed = true;
        };
      },
    };

    const audio = new GooseAudioEngine(platform);
    expect(() => audio.unlock()).not.toThrow();

    // 1. dry_fire
    const oscBeforeDry = mock.oscs.length;
    audio.handleEvents([{ type: 'dry_fire', x: 0, z: 0 }], 0, 0);
    expect(mock.oscs.length).toBeGreaterThan(oscBeforeDry);

    // 2. dog_yelp (occluded => 540Hz lowpass, zero goose honk formant)
    const filtersBeforeDog = mock.filters.length;
    audio.handleEvents([{ type: 'dog_yelp', x: 5, z: 2, occluded: true }], 0, 0);
    const dogFilters = mock.filters.slice(filtersBeforeDog);
    expect(dogFilters.some((f) => f.type === 'lowpass' && f.freqs.some((p) => p.value === 540))).toBe(true);

    // 3. goose_honk (occluded non-player => 620Hz lowpass)
    const filtersBeforeHonk = mock.filters.length;
    audio.handleEvents(
      [{ type: 'goose_honk', kind: 'alert', x: 6, z: 1, isPlayer: false, occluded: true }],
      0,
      0,
    );
    const honkFilters = mock.filters.slice(filtersBeforeHonk);
    expect(honkFilters.some((f) => f.type === 'lowpass' && f.freqs.some((p) => p.value === 620))).toBe(true);

    // 4. loot_revealed('gold') => 0ms latency lock-step with gold frame (<= 20ms redline, no 80ms delay)
    const oscBeforeGold = mock.oscs.length;
    const tGold = mock.ctx.currentTime;
    audio.handleEvents(
      [{ type: 'loot_revealed', containerId: 'c1', slotUid: 's1', rarity: 'gold' }],
      0,
      0,
    );
    const goldOscs = mock.oscs.slice(oscBeforeGold);
    expect(goldOscs.length).toBeGreaterThanOrEqual(4);
    const firstGoldStart = Math.min(...goldOscs.map((o) => o.startAt));
    expect(Math.abs(firstGoldStart - tGold)).toBeLessThanOrEqual(0.02);

    // 5. pump_shotgun 3-layer low boom + 170ms delayed metallic "ka-chak" pump rack + 580Hz occluded routing
    const oscBeforeShotgun = mock.oscs.length;
    const filtersBeforeShotgun = mock.filters.length;
    const tShotgun = mock.ctx.currentTime;
    audio.handleEvents(
      [
        {
          type: 'shot_fired',
          faction: 'player',
          weaponId: 'pump_shotgun',
          x: 0,
          z: 0,
          yaw: 0,
          occluded: false,
          isPlayer: true,
        },
      ],
      0,
      0,
    );
    const shotgunOscs = mock.oscs.slice(oscBeforeShotgun);
    // Must include heavy sub-low punch (<= 140Hz) AND delayed +170ms metallic pump rack
    expect(shotgunOscs.some((o) => o.freqs.some((f) => f.value <= 140))).toBe(true);
    expect(shotgunOscs.some((o) => o.startAt >= tShotgun + 0.16 && o.startAt <= tShotgun + 0.28)).toBe(true);

    // Occluded pump shotgun must still engage 580Hz wall lowpass
    const filtersBeforeOccShotgun = mock.filters.length;
    audio.handleEvents(
      [
        {
          type: 'shot_fired',
          faction: 'guard_goose',
          weaponId: 'pump_shotgun',
          x: 8,
          z: 2,
          yaw: 0,
          occluded: true,
          isPlayer: false,
        },
      ],
      0,
      0,
    );
    const occShotgunFilters = mock.filters.slice(filtersBeforeOccShotgun);
    expect(occShotgunFilters.some((f) => f.type === 'lowpass' && f.freqs.some((p) => p.value === 580))).toBe(true);
    expect(mock.filters.length).toBeGreaterThan(filtersBeforeShotgun);

    // 6. upgrade_stamp & cash_sell
    const oscBeforeUpgrade = mock.oscs.length;
    const events: SimEvent[] = [
      { type: 'upgrade_stamp' },
      { type: 'cash_sell', amount: 180 },
    ];
    expect(() => audio.handleEvents(events, 0, 0)).not.toThrow();
    expect(mock.oscs.length).toBeGreaterThan(oscBeforeUpgrade + 4);

    // 6b. Iter 4 new procedural SFX events (explosions, grenades, smg/dmr/silenced, bosses, vault locks, armor, ice, storm)
    const oscBeforeIter4 = mock.oscs.length;
    const iter4Events: SimEvent[] = [
      { type: 'barrel_exploded', barrelId: 'b1', x: 4, z: 2, radius: 4.5 },
      { type: 'grenade_thrown', ownerFaction: 'player', x: 0, z: 0, targetX: 6, targetZ: 0 },
      { type: 'grenade_exploded', x: 6, z: 0, radius: 4.0 },
      { type: 'shot_fired', faction: 'player', weaponId: 'smg', x: 0, z: 0, yaw: 0, occluded: false, isPlayer: true },
      { type: 'shot_fired', faction: 'player', weaponId: 'dmr', x: 0, z: 0, yaw: 0, occluded: false, isPlayer: true },
      {
        type: 'shot_fired',
        faction: 'player',
        weaponId: 'short_rifle',
        silenced: true,
        x: 0,
        z: 0,
        yaw: 0,
        occluded: false,
        isPlayer: true,
      },
      {
        type: 'boss_telegraph',
        enemyId: 'boss_1',
        bossKind: 'snow_sniper',
        telegraphType: 'sniper',
        x: 10,
        z: 0,
        targetX: 0,
        targetZ: 0,
      },
      {
        type: 'boss_telegraph',
        enemyId: 'boss_2',
        bossKind: 'harbor_juggernaut',
        telegraphType: 'charge',
        x: 8,
        z: 0,
        targetX: 0,
        targetZ: 0,
      },
      {
        type: 'boss_telegraph',
        enemyId: 'boss_3',
        bossKind: 'desert_bandit',
        telegraphType: 'grenade',
        x: 8,
        z: 2,
        targetX: 1,
        targetZ: 0,
      },
      { type: 'boss_defeated', enemyId: 'boss_1', bossKind: 'snow_sniper', bossName: '雪岭猎手', x: 10, z: 0 },
      { type: 'door_unlocked', doorId: 'd1', keyId: 'port_key', mapId: 'freight_yard', x: 2, z: 0 },
      { type: 'door_locked_deny', doorId: 'd1', requiredKeyId: 'office_key', x: 2, z: 0 },
      { type: 'armor_broken', x: 0, z: 0 },
      { type: 'footstep', faction: 'player', x: 0, z: 0, surface: 'ice', occluded: false },
      { type: 'storm_phase', intensity: 0.65 },
    ];
    expect(() => audio.handleEvents(iter4Events, 0, 0)).not.toThrow();
    expect(mock.oscs.length).toBeGreaterThan(oscBeforeIter4 + 25);

    // Verify silenced shot uses a muffled lowpass filter (<= 1100Hz)
    const filtersBeforeSilenced = mock.filters.length;
    audio.handleEvents(
      [
        {
          type: 'shot_fired',
          faction: 'player',
          weaponId: 'dmr',
          silenced: true,
          x: 0,
          z: 0,
          yaw: 0,
          occluded: false,
          isPlayer: true,
        },
      ],
      0,
      0,
    );
    const silencedFilters = mock.filters.slice(filtersBeforeSilenced);
    expect(silencedFilters.some((f) => f.type === 'lowpass' && f.freqs.some((p) => p.value <= 1100))).toBe(true);

    // 7. Visibility & audio interruption callbacks + clean unsubscribe on dispose
    expect(visCb).not.toBeNull();
    expect(interruptCb).not.toBeNull();
    interruptCb!(true);
    expect(mock.getStats().suspendCalls).toBe(1);
    interruptCb!(false);
    expect(mock.getStats().resumeCalls).toBe(1);
    visCb!(true);
    expect(mock.getStats().suspendCalls).toBe(2);

    audio.dispose();
    expect(visUnsubbed).toBe(true);
    expect(interruptUnsubbed).toBe(true);
    expect(mock.getStats().closeCalls).toBe(1);
  });

  it('supports zero-DOM streaming BGM switching, mute/hide pause-resume, extractSfx playback & full track dispose', () => {
    interface MockTrackState {
      url: string;
      playCalls: number;
      pauseCalls: number;
      stopCalls: number;
      loop: boolean;
      volume: number;
      disposed: boolean;
    }

    const mock = createMockAudioContext({ withStereoPanner: false });
    let visCb: ((hidden: boolean) => void) | null = null;
    const tracksByUrl = new Map<string, MockTrackState>();

    const platform: AudioPlatformAdapter = {
      createAudioContext: () => mock.ctx,
      onVisibilityChange: (cb) => {
        visCb = cb;
        return () => {};
      },
      createMusicTrack: (url: string): MusicTrackHandle => {
        const st: MockTrackState = {
          url,
          playCalls: 0,
          pauseCalls: 0,
          stopCalls: 0,
          loop: false,
          volume: 1,
          disposed: false,
        };
        tracksByUrl.set(url, st);
        return {
          play() {
            st.playCalls += 1;
          },
          pause() {
            st.pauseCalls += 1;
          },
          stop() {
            st.stopCalls += 1;
          },
          setLoop(loop: boolean) {
            st.loop = loop;
          },
          setVolume(volume: number) {
            st.volume = volume;
          },
          dispose() {
            st.disposed = true;
          },
        };
      },
    };

    const audio = new GooseSoundEngine(platform);
    const urls: SoundMediaUrls = {
      hideoutBgm: 'audio/bgm-hideout.mp3',
      raidBgm: 'audio/bgm-raid.mp3',
      extractSfx: 'audio/sfx-extract.mp3',
    };
    audio.setMediaUrls(urls);

    // Selecting BGM before unlock must not auto-play
    const hideoutMode: BgmMode = 'hideout';
    audio.setBgmMode(hideoutMode);
    expect(tracksByUrl.size).toBe(0);

    // Unlock immediately starts hideout BGM looping at gentle ~0.26 volume
    audio.unlock();
    const hideoutTrack = tracksByUrl.get('audio/bgm-hideout.mp3');
    expect(hideoutTrack).toBeDefined();
    expect(hideoutTrack!.playCalls).toBe(1);
    expect(hideoutTrack!.loop).toBe(true);
    expect(hideoutTrack!.volume).toBeCloseTo(0.26, 2);

    // Switching to raid stops hideout track and starts raid BGM at ~0.22 volume
    audio.setBgmMode('raid');
    const raidTrack = tracksByUrl.get('audio/bgm-raid.mp3');
    expect(hideoutTrack!.stopCalls).toBe(1);
    expect(raidTrack).toBeDefined();
    expect(raidTrack!.playCalls).toBe(1);
    expect(raidTrack!.loop).toBe(true);
    expect(raidTrack!.volume).toBeCloseTo(0.22, 2);

    // setMuted(true) pauses active BGM; setMuted(false) resumes it
    audio.setMuted(true);
    expect(raidTrack!.pauseCalls).toBe(1);
    audio.setMuted(false);
    expect(raidTrack!.playCalls).toBe(2);

    // Visibility hide / onHide pauses active BGM; onShow / foreground resumes it
    expect(visCb).not.toBeNull();
    visCb!(true);
    expect(raidTrack!.pauseCalls).toBe(2);
    visCb!(false);
    expect(raidTrack!.playCalls).toBe(3);

    // Extracted run_ended plays extractSfx once (non-looping, vol 0.55) instead of procedural fallback
    const oscsBeforeExtractMedia = mock.oscs.length;
    audio.handleEvents([{ type: 'run_ended', extracted: true }], 0, 0);
    const extractTrack = tracksByUrl.get('audio/sfx-extract.mp3');
    expect(extractTrack).toBeDefined();
    expect(extractTrack!.playCalls).toBe(1);
    expect(extractTrack!.loop).toBe(false);
    expect(extractTrack!.volume).toBeCloseTo(0.55, 2);
    expect(mock.oscs.length).toBe(oscsBeforeExtractMedia);

    // Clearing extractSfx gracefully falls back to existing procedural extraction chord
    audio.setMediaUrls({ hideoutBgm: urls.hideoutBgm, raidBgm: urls.raidBgm });
    expect(extractTrack!.disposed).toBe(true);
    const oscsBeforeFallback = mock.oscs.length;
    audio.handleEvents([{ type: 'run_ended', extracted: true }], 0, 0);
    expect(mock.oscs.length).toBeGreaterThan(oscsBeforeFallback + 3);

    // dispose() cleanly disposes all remaining MusicTrackHandles
    audio.dispose();
    expect(hideoutTrack!.disposed).toBe(true);
    expect(raidTrack!.disposed).toBe(true);
  });
});

// ============================================================================
// 2. Zero-DOM Pixel Textures, UI Icons & POT Ground Map Contract
// ============================================================================

describe('pixel-textures zero-DOM factory, icons & POT compliance', () => {
  it('generates all 17 item icons plus all 8 weapon/mod/bag UI icons without touching DOM', () => {
    const { factory, created } = createMockOffscreenFactory();

    for (const itemId of ALL_ITEM_IDS) {
      const canvas = getItemIconCanvas(itemId, factory);
      expect(canvas.width).toBe(48);
      expect(canvas.height).toBe(48);
      const url = getItemIconDataUrl(itemId, factory);
      expect(url.startsWith('data:image/png;')).toBe(true);
    }

    for (const uiKind of ALL_UI_ICON_KINDS) {
      const canvas = getUiIconCanvas(uiKind, factory);
      expect(canvas.width).toBe(48);
      expect(canvas.height).toBe(48);
      const url = getUiIconDataUrl(uiKind, factory);
      expect(url.startsWith('data:image/png;')).toBe(true);
    }

    // Also verify getItemIconDataUrl gracefully supports weapon & mod IDs
    for (const extraKind of ['smg', 'dmr', 'optic', 'ext_mag', 'silencer'] as const) {
      const url = getItemIconDataUrl(extraKind, factory);
      expect(url.startsWith('data:image/png;')).toBe(true);
    }

    // Verify every generated icon actually painted pixel strokes
    expect(created.length).toBe((ALL_ITEM_IDS.length + ALL_UI_ICON_KINDS.length) * 2 + 5);
    for (const rec of created) {
      expect(rec.fillRectCalls).toBeGreaterThan(20);
    }
  });

  it('enforces POT sizes and NearestFilter + LinearMipmapLinearFilter on texture bank & ground maps', () => {
    const { factory } = createMockOffscreenFactory();
    const bank = createPixelTextureBank(factory);

    const bankTextures = [
      bank.containerYellow,
      bank.containerRust,
      bank.busBody,
      bank.concreteWall,
      bank.brickWall,
      bank.roofFelt,
      bank.sandbag,
      bank.cargoBox,
      bank.pineFoliage,
      bank.darkMetal,
      bank.ironDoor,
      bank.chainFence,
      bank.fuelCanopy,
      bank.containerAtlas,
      bank.containerNeutral,
      bank.staticWorldAtlas,
      bank.charPalette,
      bank.grassBlade,
      bank.contactShadow,
      bank.forestFloor,
      bank.harborWater,
      bank.desertSand,
      bank.snowFloor,
      bank.aimGuideBeam,
      bank.lockReticle,
      bank.bulletHole,
      bank.smokePuff,
      bank.extractGlow,
      bank.mirrorGlass,
    ];

    for (const tex of bankTextures) {
      const img = tex.image as OffscreenCanvasLike;
      expect(isPowerOfTwo(img.width)).toBe(true);
      expect(isPowerOfTwo(img.height)).toBe(true);
      expect(tex.magFilter).toBe(PIXEL_MAG_FILTER);
      expect(tex.minFilter).toBe(PIXEL_MIN_FILTER);
    }

    expect((bank.forestFloor.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.forestFloor.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.harborWater.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.harborWater.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.desertSand.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.desertSand.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.snowFloor.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.snowFloor.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.aimGuideBeam.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.aimGuideBeam.image as OffscreenCanvasLike).height).toBe(16);
    expect((bank.lockReticle.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.lockReticle.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.bulletHole.image as OffscreenCanvasLike).width).toBe(16);
    expect((bank.bulletHole.image as OffscreenCanvasLike).height).toBe(16);
    expect((bank.pineFoliage.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.pineFoliage.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.smokePuff.image as OffscreenCanvasLike).width).toBe(32);
    expect((bank.smokePuff.image as OffscreenCanvasLike).height).toBe(32);
    expect((bank.extractGlow.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.extractGlow.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.mirrorGlass.image as OffscreenCanvasLike).width).toBe(32);
    expect((bank.mirrorGlass.image as OffscreenCanvasLike).height).toBe(32);
    expect((bank.chainFence.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.chainFence.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.fuelCanopy.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.fuelCanopy.image as OffscreenCanvasLike).height).toBe(64);
    expect((bank.staticWorldAtlas.image as OffscreenCanvasLike).width).toBe(256);
    expect((bank.staticWorldAtlas.image as OffscreenCanvasLike).height).toBe(256);
    expect((bank.containerNeutral.image as OffscreenCanvasLike).width).toBe(64);
    expect((bank.containerNeutral.image as OffscreenCanvasLike).height).toBe(64);

    // P1-13: Zero-config fallback works cleanly in headless Node without touching DOM
    setDefaultCanvasFactory(null);
    const headlessBank = createPixelTextureBank();
    expect((headlessBank.staticWorldAtlas.image as OffscreenCanvasLike).width).toBe(256);
    headlessBank.dispose();

    // Verify hideout with 5th merchant station + snow_outpost with ice & campfire render cleanly
    const hideoutStub = makeStubMap('hideout_yard');
    hideoutStub.stations.push({
      id: 'st_merchant',
      kind: 'merchant',
      label: '黑市鹅',
      actionLabel: '黑市',
      x: -3.4,
      z: 2.6,
      radius: 2.3,
    });
    const hideoutTex = createGroundMapTexture(hideoutStub, factory);
    const hideoutImg = hideoutTex.image as OffscreenCanvasLike;
    expect(hideoutImg.width).toBe(512);
    expect(hideoutImg.height).toBe(512);
    expect(isPowerOfTwo(hideoutImg.width)).toBe(true);
    expect(hideoutTex.magFilter).toBe(PIXEL_MAG_FILTER);
    expect(hideoutTex.minFilter).toBe(PIXEL_MIN_FILTER);
    hideoutTex.dispose();

    // Verify all 4 raid maps generate POT 1024x1024 textures with unmistakably distinct average ground RGB
    const raidMapIds: readonly MapId[] = ['bus_alley', 'freight_yard', 'desert_depot', 'snow_outpost'];
    const avgRgbByMap = new Map<MapId, [number, number, number]>();

    for (const mapId of raidMapIds) {
      const localMock = createMockOffscreenFactory();
      const raidTex = createGroundMapTexture(makeStubMap(mapId), localMock.factory);
      const raidImg = raidTex.image as OffscreenCanvasLike;
      expect(raidImg.width).toBe(1024);
      expect(raidImg.height).toBe(1024);
      expect(isPowerOfTwo(raidImg.width)).toBe(true);
      expect(raidTex.magFilter).toBe(PIXEL_MAG_FILTER);
      expect(raidTex.minFilter).toBe(PIXEL_MIN_FILTER);

      const rec = localMock.created[0]!;
      expect(rec.totalArea).toBeGreaterThan(0);
      avgRgbByMap.set(mapId, [
        rec.weightedR / rec.totalArea,
        rec.weightedG / rec.totalArea,
        rec.weightedB / rec.totalArea,
      ]);
      raidTex.dispose();
    }

    // Every pair of the 4 raid maps must have strong perceptual RGB distance (> 45) — never look identical!
    for (let i = 0; i < raidMapIds.length; i++) {
      for (let j = i + 1; j < raidMapIds.length; j++) {
        const a = avgRgbByMap.get(raidMapIds[i]!)!;
        const b = avgRgbByMap.get(raidMapIds[j]!)!;
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        expect(
          dist,
          `Ground palette distance between ${raidMapIds[i]} and ${raidMapIds[j]} must be unmistakably distinct`,
        ).toBeGreaterThan(45);
      }
    }

    // Biome chromatic sanity checks
    const busRgb = avgRgbByMap.get('bus_alley')!;
    const freightRgb = avgRgbByMap.get('freight_yard')!;
    const desertRgb = avgRgbByMap.get('desert_depot')!;
    const snowRgb = avgRgbByMap.get('snow_outpost')!;

    // Bus Alley: warm olive meadow (G > B)
    expect(busRgb[1]).toBeGreaterThan(busRgb[2] + 10);
    // Freight Yard: cool blue-gray harbor concrete (B > R)
    expect(freightRgb[2]).toBeGreaterThan(freightRgb[0]);
    // Desert Depot: warm ochre-gold sand & red earth (R > G > B, strong warm spread)
    expect(desertRgb[0]).toBeGreaterThan(desertRgb[1] + 20);
    expect(desertRgb[0] - desertRgb[2]).toBeGreaterThan(60);
    // Snow Outpost: soft cool ice-blue snowfield (bright, B > R, never glaring pure 255 white)
    expect(snowRgb[2]).toBeGreaterThan(snowRgb[0]);
    expect((snowRgb[0] + snowRgb[1] + snowRgb[2]) / 3).toBeGreaterThan(150);
    expect((snowRgb[0] + snowRgb[1] + snowRgb[2]) / 3).toBeLessThan(235);

    // Verify snow_outpost with 'ice' surface and 'campfire'/'chain_fence' landmarks paints cleanly
    const snowLandmarkStub = makeStubMap('snow_outpost');
    snowLandmarkStub.obstacles.push(
      {
        id: 'cf_1',
        kind: 'campfire',
        material: 'wood',
        x: 0,
        z: 0,
        halfW: 0.7,
        halfD: 0.7,
        height: 0.6,
        blocksSight: false,
        blocksBullet: false,
        blocksMove: true,
      },
      {
        id: 'fence_1',
        kind: 'chain_fence',
        material: 'metal',
        x: 6,
        z: 0,
        halfW: 3.0,
        halfD: 0.15,
        height: 2.4,
        blocksSight: false,
        blocksBullet: false,
        blocksMove: true,
      },
    );
    snowLandmarkStub.getSurfaceAt = (x, z) => (Math.hypot(x, z) < 8 ? 'ice' : 'grass');
    const iceTex = createGroundMapTexture(snowLandmarkStub, factory);
    expect((iceTex.image as OffscreenCanvasLike).width).toBe(1024);
    iceTex.dispose();

    // Wave 4: Verify createStaticWorldAtlas generates distinct 256x256 POT biome skins across all 4 raid maps!
    const atlasRgbByMap = new Map<MapId, [number, number, number]>();
    const atlasCallsByMap = new Map<MapId, number>();
    for (const mapId of raidMapIds) {
      const localMock = createMockOffscreenFactory();
      const atlasTex = createStaticWorldAtlas(mapId, localMock.factory);
      const atlasImg = atlasTex.image as OffscreenCanvasLike;
      expect(atlasImg.width, `${mapId} staticWorldAtlas width must be 256`).toBe(256);
      expect(atlasImg.height, `${mapId} staticWorldAtlas height must be 256`).toBe(256);
      expect(isPowerOfTwo(atlasImg.width)).toBe(true);
      expect(atlasTex.magFilter).toBe(PIXEL_MAG_FILTER);
      expect(atlasTex.minFilter).toBe(PIXEL_MIN_FILTER);

      const rec = localMock.created[0]!;
      expect(rec.fillRectCalls).toBeGreaterThan(200);
      expect(rec.totalArea).toBeGreaterThan(0);
      atlasRgbByMap.set(mapId, [
        rec.weightedR / rec.totalArea,
        rec.weightedG / rec.totalArea,
        rec.weightedB / rec.totalArea,
      ]);
      atlasCallsByMap.set(mapId, rec.fillRectCalls);
      atlasTex.dispose();
    }

    // Every pair of the 4 raid biomes must have unmistakable architectural/foliage atlas RGB separation!
    for (let i = 0; i < raidMapIds.length; i++) {
      for (let j = i + 1; j < raidMapIds.length; j++) {
        const a = atlasRgbByMap.get(raidMapIds[i]!)!;
        const b = atlasRgbByMap.get(raidMapIds[j]!)!;
        const dist = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        expect(
          dist,
          `staticWorldAtlas RGB distance between ${raidMapIds[i]} and ${raidMapIds[j]} must be unmistakably distinct`,
        ).toBeGreaterThan(25);
      }
    }

    const freightAtlasRgb = atlasRgbByMap.get('freight_yard')!;
    const desertAtlasRgb = atlasRgbByMap.get('desert_depot')!;
    const snowAtlasRgb = atlasRgbByMap.get('snow_outpost')!;
    // Freight Yard: cool maritime steel-blue bias (B > R)
    expect(freightAtlasRgb[2]).toBeGreaterThan(freightAtlasRgb[0] + 10);
    // Desert Depot: warm sandstone ochre-red bias (R > G > B)
    expect(desertAtlasRgb[0]).toBeGreaterThan(desertAtlasRgb[1] + 18);
    expect(desertAtlasRgb[1]).toBeGreaterThan(desertAtlasRgb[2] + 22);
    // Snow Outpost: luminous snow-capped cool ice-white-blue (bright & B > R)
    expect(snowAtlasRgb[2]).toBeGreaterThan(snowAtlasRgb[0]);
    expect((snowAtlasRgb[0] + snowAtlasRgb[1] + snowAtlasRgb[2]) / 3).toBeGreaterThan(145);

    bank.dispose();
  });

  it('exports TouchAimGuideState, AimGuideOptions & GooseRenderer.setAimGuide / setTouchAimGuide methods', () => {
    const sampleGuide: TouchAimGuideState = {
      active: true,
      firing: false,
      dirX: 1,
      dirZ: 0,
      lockedEnemyId: 'enemy_1',
      cancelled: true,
      weaponId: 'pump_shotgun',
      spreadDeg: 12,
    };
    const sampleOpts: AimGuideOptions = {
      cancelled: true,
      weaponId: 'pump_shotgun',
      spreadDeg: 12,
    };
    expect(sampleGuide.active).toBe(true);
    expect(sampleOpts.weaponId).toBe('pump_shotgun');
    expect(typeof GooseRenderer.prototype.setTouchAimGuide).toBe('function');
    expect(typeof GooseRenderer.prototype.setAimGuide).toBe('function');
  });
});

// ============================================================================
// 3. Static Source Gate for packages/render & packages/audio
// ============================================================================

describe('render & audio static engineering redlines', () => {
  it('enforces named THREE imports, zero postprocessing, zero direct document., and frustumCulled=false on all InstancedMesh', () => {
    const renderFiles = readdirSync(RENDER_SRC_DIR).filter((f) => f.endsWith('.ts'));
    const audioFiles = readdirSync(AUDIO_SRC_DIR).filter((f) => f.endsWith('.ts'));

    let totalInstancedMeshes = 0;

    for (const file of renderFiles) {
      const src = readFileSync(join(RENDER_SRC_DIR, file), 'utf8');

      // Zero wildcard Three.js import
      expect(src, `${file} must not use import * as THREE`).not.toMatch(/import\s+\*\s+as\s+THREE\b/);

      // Zero fullscreen postprocessing imports
      expect(src, `${file} must not import postprocessing`).not.toMatch(
        /postprocessing|EffectComposer|UnrealBloomPass|SSAOPass|BokehPass/,
      );

      // Zero direct document. calls AND zero obfuscated 'doc' + 'ument' concatenation workarounds (P1-13)
      expect(src, `${file} must not directly access document.`).not.toMatch(/\bdocument\s*\./);
      expect(src, `${file} must not concatenate 'doc' + 'ument'`).not.toMatch(/['"`]doc['"`]\s*\+\s*['"`]ument['"`]/);

      // Every new InstancedMesh(...) assignment must set frustumCulled = false AND dispose cleanly
      const instRegex = /([\w.]+)\s*=\s*new\s+InstancedMesh\s*\(/g;
      let match: RegExpExecArray | null;
      while ((match = instRegex.exec(src)) !== null) {
        totalInstancedMeshes += 1;
        const varName = match[1]!;
        const after = src.slice(match.index, match.index + 420);
        const escaped = varName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        expect(
          after,
          `${file}: ${varName} InstancedMesh must explicitly set frustumCulled = false`,
        ).toMatch(new RegExp(`${escaped}\\.frustumCulled\\s*=\\s*false`));

        if (varName.startsWith('this.')) {
          expect(
            src,
            `${file}: ${varName} InstancedMesh must be explicitly disposed via .dispose()`,
          ).toMatch(new RegExp(`${escaped}\\.dispose\\s*\\(`));
        }
      }
    }

    expect(totalInstancedMeshes).toBeGreaterThanOrEqual(13);

    for (const file of audioFiles) {
      const src = readFileSync(join(AUDIO_SRC_DIR, file), 'utf8');
      expect(src, `${file} must not directly access document.`).not.toMatch(/\bdocument\s*\./);
      expect(src, `${file} must not concatenate 'doc' + 'ument'`).not.toMatch(/['"`]doc['"`]\s*\+\s*['"`]ument['"`]/);
      expect(src, `${file} must not directly access window.`).not.toMatch(/\bwindow\s*\./);
      expect(src, `${file} must not instantiate DOM Audio directly`).not.toMatch(/\bnew\s+Audio\s*\(/);
    }

    // Verify Iter 2-4 3A shader, landmark, boss, armor & gameplay visual upgrades exist in source
    const fovSrc = readFileSync(join(RENDER_SRC_DIR, 'fov-mask.ts'), 'utf8');
    expect(fovSrc).toContain('0x161422');
    expect(fovSrc).toContain('smax(');
    expect(fovSrc).toContain('0.45');
    expect(fovSrc).toContain('0.85');
    expect(fovSrc).toContain('setTheme(');

    const texSrc = readFileSync(join(RENDER_SRC_DIR, 'pixel-textures.ts'), 'utf8');
    expect(texSrc).toContain('#768272');
    expect(texSrc).toContain('#B8D4D8');
    expect(texSrc).toContain('#688292');
    expect(texSrc).toContain('staticWorldAtlas');
    expect(texSrc).toContain('containerNeutral');

    const modelsSrc = readFileSync(join(RENDER_SRC_DIR, 'models.ts'), 'utf8');
    expect(modelsSrc).toContain('uPeekCamPos');
    expect(modelsSrc).toContain('goose-peek-dither-capsule-v2');
    expect(modelsSrc).toContain('vPeekWorldPos.z > uPeekPlayerPos.z + 0.16');
    expect(modelsSrc).toContain('peekT > 0.12 && peekT < 0.965');
    expect(modelsSrc).toContain('0.98');
    expect(modelsSrc).toContain('hideout_stash_canopy');
    expect(modelsSrc).toContain('hideout_old_mirror_glass');
    expect(modelsSrc).toContain('hideout_merchant_goose');
    expect(modelsSrc).toContain('gantry_pillar');
    expect(modelsSrc).toContain('batch_chain_fence');
    expect(modelsSrc).toContain('alphaTest: 0.5');
    expect(modelsSrc).toContain('fuel_canopy');
    expect(modelsSrc).toContain('campfire');
    expect(modelsSrc).toContain('batch_static_tall');
    expect(modelsSrc).toContain('batch_static_props');
    expect(modelsSrc).toContain('captain_goose');
    expect(modelsSrc).toContain('harbor_juggernaut');
    expect(modelsSrc).toContain('desert_bandit');
    expect(modelsSrc).toContain('snow_sniper');
    expect(modelsSrc).toContain('door_lock_');
    expect(modelsSrc).toContain('buildCompanionGoslingMesh');
    expect(modelsSrc).toContain('pet_gosling');
    expect(modelsSrc).toContain('gold_plume');
    expect(modelsSrc).toContain('boss_crown');
    expect(modelsSrc).toContain("'nvg'");

    const rendererSrc = readFileSync(join(RENDER_SRC_DIR, 'renderer.ts'), 'utf8');
    expect(rendererSrc).toContain('outsidePlayerFov');
    expect(rendererSrc).toContain('0.068');
    expect(rendererSrc).toContain('extractSmokeInst');
    expect(rendererSrc).toContain('this.grassMesh.dispose()');
    expect(rendererSrc).toContain('this.containerBaseInst.dispose()');
    expect(rendererSrc).toContain('this.containerLidInst.dispose()');
    expect(rendererSrc).toContain('setTouchAimGuide');
    expect(rendererSrc).toContain('setAimGuide');
    expect(rendererSrc).toContain('castAimRay(');
    expect(rendererSrc).not.toContain('computeAimGuideDist');
    expect(rendererSrc).not.toMatch(/door\.openAnim\s*>/);
    expect(rendererSrc).toContain('this.aimGuideMesh.geometry.dispose()');
    expect(rendererSrc).toContain('this.shotgunFanMesh.geometry.dispose()');
    expect(rendererSrc).toContain('this.lockReticleMesh.geometry.dispose()');
    expect(rendererSrc).toContain('this.barrelInst.dispose()');
    expect(rendererSrc).toContain('this.grenadeInst.dispose()');
    expect(rendererSrc).toContain('this.tacticalRingInst.dispose()');
    expect(rendererSrc).toContain('this.blastBallInst.dispose()');
    expect(rendererSrc).toContain('this.campfireFlameInst.dispose()');
    expect(rendererSrc).toContain('this.bossLaserMesh.geometry.dispose()');
    expect(rendererSrc).toContain('stormIntensity');
    expect(rendererSrc).toContain('sandstormIntensity');
    expect(rendererSrc).toContain('harborWater');
    expect(rendererSrc).toContain('desertSand');
    expect(rendererSrc).toContain('snowFloor');
    expect(rendererSrc).toContain('0x0d1b2e');
    expect(rendererSrc).toContain('0x221318');
    expect(rendererSrc).toContain('0x101c30');

    // P1-6: Barrel explosion anim expands outward (progress = 1 - clamp(b.explodeAnim, 0, 1)) to 4.2m
    expect(rendererSrc).toContain('BARREL_BLAST_RADIUS = 4.2');
    expect(rendererSrc).toContain('1 - clamp(b.explodeAnim, 0, 1)');
    expect(rendererSrc).not.toContain('Math.max(2.6, b.radius)');

    // P1-7 (LL-028): Boss sniper laser & charge/grenade telegraphs MUST precede visibleToPlayer culling
    const enemyLoopStart = rendererSrc.indexOf('private updateEnemiesAndShadows(');
    const bossTelegraphIdx = rendererSrc.indexOf("telType === 'sniper'", enemyLoopStart);
    const visSkipIdx = rendererSrc.indexOf('if (!en.visibleToPlayer)', enemyLoopStart);
    expect(enemyLoopStart).toBeGreaterThan(0);
    expect(bossTelegraphIdx).toBeGreaterThan(enemyLoopStart);
    expect(visSkipIdx).toBeGreaterThan(bossTelegraphIdx);

    // P2-3: Muzzle point light decays from recorded peak/duration (never hardcoded 5.8 / 0.055)
    expect(rendererSrc).toContain('this.muzzleLightPeak * (this.muzzleLightTimer / this.muzzleLightMaxTimer)');
    expect(rendererSrc).not.toContain('5.8 * (this.muzzleLightTimer / 0.055)');

    // Iter 5: 3D companion safebox gosling integration & clean disposal
    expect(rendererSrc).toContain('buildCompanionGoslingMesh(');
    expect(rendererSrc).toContain('petCelebrateTimer');
    expect(rendererSrc).toContain('this.companionGosling.dispose()');

    // Wave 4: Per-MapId biome staticWorldAtlas lifecycle + container gold proximity ring (+0 DC) + merchant awning clearance
    expect(rendererSrc).toContain('createStaticWorldAtlas(');
    expect(rendererSrc).toContain('this.mapStaticAtlas.dispose()');
    expect(rendererSrc).toContain("snapshot.interactPrompt?.kind === 'container'");
    expect(modelsSrc).toContain('remapTopFaceToAtlasTile(');
    expect(modelsSrc).toContain('vz - 0.30');
    // P1-07: Zero transparent DoubleSide materials in renderer.ts (prevents WebGL double-submission!)
    const rendererCodeNoComments = rendererSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(rendererCodeNoComments).not.toMatch(/\bDoubleSide\b/);
    const frontSideMatches = rendererCodeNoComments.match(/side:\s*FrontSide\b/g) ?? [];
    expect(frontSideMatches.length).toBeGreaterThanOrEqual(7);

    // models.ts must never combine transparent: true with DoubleSide (opaque alphaTest chain-link fence is exempt)
    const modelsCodeNoComments = modelsSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(modelsCodeNoComments).not.toMatch(/transparent\s*:\s*true[\s\S]{0,160}side\s*:\s*DoubleSide/);
    expect(modelsCodeNoComments).not.toMatch(/side\s*:\s*DoubleSide[\s\S]{0,160}transparent\s*:\s*true/);
  });

  it('enforces P2-03 storm-night readability lighting floor across all 4 raid maps', () => {
    expect(STORM_HEMI_INTENSITY_FACTOR).toBeGreaterThanOrEqual(0.56);
    expect(STORM_HEMI_INTENSITY_FLOOR).toBeGreaterThanOrEqual(0.56);
    expect(STORM_SUN_INTENSITY_FACTOR).toBeGreaterThanOrEqual(0.48);
    expect(STORM_SUN_INTENSITY_FLOOR).toBeGreaterThanOrEqual(0.48);

    const raidMapIds: readonly MapId[] = ['bus_alley', 'freight_yard', 'desert_depot', 'snow_outpost'];
    for (const mapId of raidMapIds) {
      const day = computeStormLighting(mapId, 0, 0);
      const peakStorm = computeStormLighting(mapId, 1, mapId === 'desert_depot' ? 1 : 0);

      // Storm night stays unmistakably darker & more atmospheric than daytime
      expect(peakStorm.sunIntensity, `${mapId} storm sun must darken vs day`).toBeLessThan(day.sunIntensity);
      expect(peakStorm.hemiIntensity, `${mapId} storm hemi must darken vs day`).toBeLessThan(day.hemiIntensity);

      // Mobile readability floor: silhouettes, crates & cover edges remain legible
      expect(peakStorm.hemiIntensity, `${mapId} storm hemi intensity floor`).toBeGreaterThanOrEqual(0.56);
      expect(peakStorm.sunIntensity, `${mapId} storm sun intensity floor`).toBeGreaterThanOrEqual(0.48);
      expect(peakStorm.fovShadowOpacity, `${mapId} storm FOV opacity cap`).toBeLessThanOrEqual(0.70);
      expect(peakStorm.rimEmissiveIntensity, `${mapId} storm rim contrast lift`).toBeGreaterThan(0);
      expect(day.rimEmissiveIntensity, `${mapId} daytime rim lift must be 0`).toBe(0);
    }
  });

  it('verifies honest 4-map peak DC <= 43 (hard redline <= 45) with 5 enemies + 1 boss + separate grenade/blast/HUD, real Tris <= 55k', () => {
    const { factory } = createMockOffscreenFactory();
    const bank = createPixelTextureBank(factory);

    const countTris = (geo: BufferGeometry | undefined): number => {
      if (!geo) return 0;
      if (geo.index) return Math.round(geo.index.count / 3);
      const pos = geo.getAttribute('position');
      return pos ? Math.round(pos.count / 3) : 0;
    };

    const countVisibleMeshes = (root: Object3D): { mainDC: number; shadowDC: number; tris: number } => {
      let mainDC = 0;
      let shadowDC = 0;
      let tris = 0;
      root.traverse((obj) => {
        const m = obj as Mesh;
        if (m.isMesh && m.visible) {
          mainDC += 1;
          if (m.castShadow) shadowDC += 1;
          tris += countTris(m.geometry);
        }
      });
      return { mainDC, shadowDC, tris };
    };

    // 1. Player goose rig strictly <= 4 Main DC + 1 Shadow DC across all armor tiers, 4 feathers & 5 helmets
    const player = buildPlayerGooseRig(bank);
    const pBase = countVisibleMeshes(player.root);
    expect(pBase.mainDC).toBeLessThanOrEqual(4);
    expect(pBase.shadowDC).toBe(1);
    expect(player.torsoMesh.castShadow).toBe(true);
    expect(player.headMesh.castShadow).toBe(false);
    expect(player.weaponMesh.castShadow).toBe(false);
    expect(player.feetMesh.castShadow).toBe(false);

    const baseTorsoVerts = player.torsoMesh.geometry.getAttribute('position').count;
    player.applyAppearance({ featherColor: 'cream', helmetStyle: 'hardhat' }, 'smg', 2);
    expect(player.activeArmorTier).toBe(2);
    const armor2Verts = player.torsoMesh.geometry.getAttribute('position').count;
    expect(armor2Verts).toBeGreaterThan(baseTorsoVerts);
    expect(countVisibleMeshes(player.root).mainDC).toBeLessThanOrEqual(4);

    player.applyAppearance({ featherColor: 'charcoal', helmetStyle: 'bucket' }, 'dmr', 3);
    expect(player.activeArmorTier).toBe(3);
    const armor3Verts = player.torsoMesh.geometry.getAttribute('position').count;
    expect(armor3Verts).toBeGreaterThanOrEqual(armor2Verts);
    expect(countVisibleMeshes(player.root).mainDC).toBeLessThanOrEqual(4);

    // Exhaustively verify all 4 feather colors (incl. gold_plume) & all 5 helmet styles (incl. boss_crown & nvg) stay <= 4 DC
    const allFeathers: readonly FeatherColorId[] = ['snow', 'cream', 'charcoal', 'gold_plume'];
    const allHelmets: readonly HelmetStyleId[] = ['steel', 'hardhat', 'bucket', 'boss_crown', 'nvg'];
    const distinctHeadGeos = new Set<BufferGeometry>();
    for (const featherColor of allFeathers) {
      for (const helmetStyle of allHelmets) {
        player.applyAppearance({ featherColor, helmetStyle }, 'short_rifle', 3);
        const stats = countVisibleMeshes(player.root);
        expect(stats.mainDC, `${featherColor}/${helmetStyle} mainDC must be <= 4`).toBeLessThanOrEqual(4);
        expect(stats.shadowDC, `${featherColor}/${helmetStyle} shadowDC must be 1`).toBe(1);
        distinctHeadGeos.add(player.headMesh.geometry);
      }
    }
    expect(distinctHeadGeos.size).toBe(5);

    // Verify gold_plume applies warm golden gradient on feathers while preserving non-feather accent colors
    player.applyAppearance({ featherColor: 'gold_plume', helmetStyle: 'nvg' }, 'short_rifle', 2);
    const torsoColors = player.torsoMesh.geometry.getAttribute('color');
    expect(torsoColors.getX(0)).toBeGreaterThan(torsoColors.getZ(0) + 0.35);
    const lastTorsoVert = torsoColors.count - 1;
    expect(torsoColors.getX(lastTorsoVert)).toBeCloseTo(1.0, 4);
    expect(torsoColors.getY(lastTorsoVert)).toBeCloseTo(1.0, 4);
    expect(torsoColors.getZ(lastTorsoVert)).toBeCloseTo(1.0, 4);

    // Verify NVG helmet includes glowing emerald binocular lens vertices (+0 extra DC)
    const nvgColors = player.headMesh.geometry.getAttribute('color');
    let hasEmeraldNvgLens = false;
    for (let i = 0; i < nvgColors.count; i++) {
      if (nvgColors.getY(i) > 1.1 && nvgColors.getY(i) > nvgColors.getX(i) * 3) {
        hasEmeraldNvgLens = true;
        break;
      }
    }
    expect(hasEmeraldNvgLens).toBe(true);

    expect(player.torsoMesh.material).toBe(player.material);
    expect(player.headMesh.material).toBe(player.material);
    expect(player.weaponMesh.material).toBe(player.material);
    expect(player.feetMesh.material).toBe(player.material);

    // 1b. Companion Safebox Gosling (`pet_gosling`): strictly 1 Main DC, 0 Shadow DC, reuses player.material
    const pet = buildCompanionGoslingMesh(player.material);
    expect(pet.mesh.name).toBe('pet_gosling');
    expect(pet.mesh.castShadow).toBe(false);
    expect(pet.mesh.receiveShadow).toBe(true);
    expect(pet.mesh.material).toBe(player.material);
    const petStats = countVisibleMeshes(pet.mesh);
    expect(petStats.mainDC).toBe(1);
    expect(petStats.shadowDC).toBe(0);
    expect(petStats.tris).toBeGreaterThan(100);
    expect(petStats.tris).toBeLessThan(800);
    const petColorAttr = pet.mesh.geometry.getAttribute('color');
    const safeboxColorBefore = petColorAttr.getX(petColorAttr.count - 1);
    pet.setGoldGlow(1.0);
    const safeboxColorAfter = petColorAttr.getX(petColorAttr.count - 1);
    expect(safeboxColorAfter).toBeGreaterThan(safeboxColorBefore);
    pet.setGoldGlow(0);

    // 2. Unified 2-DC containers (1 base InstancedMesh + 1 lid InstancedMesh with 4 distinct kind colors)
    const unifiedContainers = buildUnifiedContainerGeometries();
    const containerBaseTris = countTris(unifiedContainers.baseGeo);
    const containerLidTris = countTris(unifiedContainers.lidGeo);
    expect(containerBaseTris).toBeGreaterThan(0);
    expect(containerLidTris).toBeGreaterThan(0);
    const kindHexSet = new Set([
      CONTAINER_VISUAL_SPECS.wood_crate.baseHex,
      CONTAINER_VISUAL_SPECS.toolbox.baseHex,
      CONTAINER_VISUAL_SPECS.military_box.baseHex,
      CONTAINER_VISUAL_SPECS.safe.baseHex,
    ]);
    expect(kindHexSet.size).toBe(4);

    // 3. Regular enemies & all 4 named Bosses use single merged 1 Main DC & 0 Shadow DC (P1-07!)
    let maxRegularEnemyTris = 0;
    for (const faction of ['guard_goose', 'stray_dog'] as const) {
      const rig = buildEnemyRig(faction, bank);
      const stats = countVisibleMeshes(rig.root);
      expect(stats.mainDC, `${faction} must be merged into 1 Main DC`).toBe(1);
      expect(stats.shadowDC, `${faction} must not cast shadows`).toBe(0);
      maxRegularEnemyTris = Math.max(maxRegularEnemyTris, stats.tris);
      rig.dispose();
    }

    let maxBossTris = 0;
    for (const bossKind of ['captain_goose', 'harbor_juggernaut', 'desert_bandit', 'snow_sniper'] as const) {
      const rig = buildEnemyRig(bossKind === 'desert_bandit' ? 'stray_dog' : 'guard_goose', bank, bossKind);
      expect(rig.root.scale.x).toBeGreaterThanOrEqual(1.32);
      expect(rig.root.scale.x).toBeLessThanOrEqual(1.38);
      const stats = countVisibleMeshes(rig.root);
      expect(stats.mainDC, `${bossKind} boss must be merged into 1 Main DC`).toBe(1);
      expect(stats.shadowDC, `${bossKind} boss must not cast shadows`).toBe(0);
      maxBossTris = Math.max(maxBossTris, stats.tris);
      rig.dispose();
    }

    const barrelGeo = buildExplosiveBarrelGeometry();
    const barrelTris = countTris(barrelGeo);
    barrelGeo.dispose();

    const grenadeGeo = buildGrenadeGeometry();
    const grenadeTris = countTris(grenadeGeo);
    grenadeGeo.dispose();

    // 4. Audit ALL 4 REAL RAID MAPS for strict runtime Draw Call (<= 45) & Triangle (<= 55,000) budgets!
    const realMaps = [
      createBusAlleyMap(),
      createFreightYardMap(),
      createDesertDepotMap(),
      createSnowOutpostMap(),
    ];

    for (const realMap of realMaps) {
      const biomeAtlas = createStaticWorldAtlas(realMap.id, factory);
      const staticWorld = buildStaticWorld(realMap, bank, undefined, undefined, biomeAtlas);
      const staticMeshes = staticWorld.group.children as Mesh[];
      const staticMainDC = staticMeshes.length;
      const staticShadowDC = staticMeshes.filter((m) => m.castShadow).length;
      const staticTris = staticMeshes.reduce((acc, m) => acc + countTris(m.geometry), 0);

      // Static world must stay <= 4 Main DC and <= 1 Shadow DC on EVERY real map (biome atlas adds +0 DC!)
      expect(staticMainDC, `${realMap.id} staticMainDC must be <= 4`).toBeLessThanOrEqual(4);
      expect(staticShadowDC, `${realMap.id} staticShadowDC must be <= 1`).toBeLessThanOrEqual(1);
      const tallMesh = staticMeshes.find((m) => m.name === 'batch_static_tall');
      const propsMesh = staticMeshes.find((m) => m.name === 'batch_static_props');
      expect((tallMesh!.material as MeshStandardMaterial).map).toBe(biomeAtlas);
      expect((propsMesh!.material as MeshStandardMaterial).map).toBe(biomeAtlas);

      if (realMap.id === 'freight_yard') {
        const fenceMesh = staticMeshes.find((m) => m.name === 'batch_chain_fence');
        expect(fenceMesh).toBeDefined();
        expect(fenceMesh!.castShadow).toBe(false);
        expect((fenceMesh!.material as MeshStandardMaterial).alphaTest).toBe(0.5);
      }

      const roofs = buildRoofRigs(realMap.roofZones, bank, realMap.id);
      // P1-8: South Port gantry crane roof zone MUST NOT spawn a floating felt roof / AC box!
      expect(
        roofs.some((r) => r.id.includes('gantry')),
        `${realMap.id} must skip gantry roof zones`,
      ).toBe(false);

      let roofMainDC = 0;
      let roofShadowDC = 0;
      let roofTris = 0;
      for (const r of roofs) {
        roofMainDC += 1;
        if (r.mesh.castShadow) roofShadowDC += 1;
        roofTris += countTris(r.mesh.geometry);
      }
      expect(roofShadowDC, `${realMap.id} roofs must not cast shadows`).toBe(0);

      if (realMap.id === 'desert_depot') {
        const canopyRoof = roofs.find((r) => r.id.includes('canopy'));
        expect(canopyRoof).toBeDefined();
        expect((canopyRoof!.mesh.material as MeshStandardMaterial).map).toBe(bank.fuelCanopy);
      }

      let doorMainDC = 0;
      let doorShadowDC = 0;
      let doorTris = 0;
      for (const d of realMap.doors) {
        const rig = buildDoorRig(d, bank);
        const ds = countVisibleMeshes(rig.root);
        doorMainDC += ds.mainDC;
        doorShadowDC += ds.shadowDC;
        doorTris += ds.tris;
        rig.dispose();
      }
      expect(doorShadowDC, `${realMap.id} doors/locks must not cast shadows`).toBe(0);

      // Honest peak runtime Draw Call budget (Shadow Pass + Main Pass + Full Chaos Combat FX + WeChat HUD Quad):
      // - Static Main + Static Shadow + Roofs + Doors (incl. vault lock badge)
      // - Ground (1) + Skirt (1) + FOV Stencil/Outer/Inner (3) + Containers Base/Lid (2) + Extract Disc & Smoke (2)
      // - Explosive Barrels (1) + Dynamic Contact Shadows (1) + Optional Grass (0/1) + Optional Campfire Flames (0/1)
      // - Player Main (4) + Player Shadow (1) + Companion Gosling (1 Main, 0 Shadow)
      // - Realistic Peak Visible Enemies: 5 Active Regular Enemies (5 x 1 DC) + 1 Active Boss (1 x 1 DC) = 6 DC
      // - Peak Combat FX (ALL active simultaneously, zero DoubleSide transparent double-submission!):
      //   unified cubeInst (cubes+feathers+tracers+muzzleFlash: 1) + bulletHoleInst (1) +
      //   unified tacticalRingInst (tactical rings+sound ripples: 1) + separate grenadeInst (1) +
      //   separate blastBallInst (1) + bossLaserMesh (1) + aimGuide/shotgunFan (1) + lockReticle (1) = 8 DC
      // - WeChat 2D Offscreen HUD Overlay Quad (1 DC)
      const hasGrass = realMap.id !== 'freight_yard' && realMap.id !== 'desert_depot';
      const campfireCount = realMap.obstacles.filter((o) => o.kind === 'campfire').length;
      const hasCampfire = campfireCount > 0;
      const containersDC = 2;
      const peakRegularEnemies = 5;
      const peakBossEnemies = 1;
      const enemiesDC = (peakRegularEnemies + peakBossEnemies) * 1;
      const worldDynamicDC = 2 + 3 + containersDC + 2 + 1 + 1 + (hasGrass ? 1 : 0) + (hasCampfire ? 1 : 0);
      const peakCombatFxDC = 1 + 1 + 1 + 1 + 1 + 1 + 1 + 1; // 8 DC (separate grenade + separate blastBall!)
      const wechatHudDC = 1;
      const totalPeakDC =
        staticMainDC +
        staticShadowDC +
        roofMainDC +
        roofShadowDC +
        doorMainDC +
        doorShadowDC +
        worldDynamicDC +
        pBase.mainDC +
        pBase.shadowDC +
        petStats.mainDC +
        petStats.shadowDC +
        enemiesDC +
        peakCombatFxDC +
        wechatHudDC;

      expect(
        totalPeakDC,
        `${realMap.id} honest peak DC (${totalPeakDC}) must be <= 43 (hard redline <= 45)`,
      ).toBeLessThanOrEqual(43);

      // Real measured dynamic triangle counts (no magic +3000 placeholder!)
      const grassTris = hasGrass ? (realMap.id === 'snow_outpost' ? 110 : 650) * 36 : 0;
      const containerTris = realMap.containers.length * (containerBaseTris + containerLidTris);
      const totalBarrelTris = (realMap.barrels?.length ?? 0) * barrelTris;
      const groundAndFovTris = 2 + 2 + 128 + 2 + 2; // ground, skirt, 128-tri vis fan, outer/inner shade planes
      const extractTris = 4 * 2 + 48 * 2; // up to 4 extract discs + 48 smoke puffs
      const dynShadowsAndHolesTris = (2 + peakRegularEnemies + peakBossEnemies + 4) * 2 + 24 * 2;
      const peakCubeFxTris = (80 + 24 + 16 + 2) * 12; // 80 cubes + 24 feathers + 16 tracers + 2 muzzle boxes
      const peakRingTris = 16 * 56; // 16 active 28-segment rings (tactical warnings + occluded ripples)
      const peakGrenadeAndBlastTris = 4 * grenadeTris + 4 * 80; // 4 airborne grenades + 4 icosahedron fireballs
      const campfireFlameTris = campfireCount * 24; // 2 crossed boxes per campfire
      const overlayAndLaserTris = 2 + 12 + 2 + 2; // boss laser + 12-seg shotgun fan + lock reticle + WeChat HUD quad
      const realDynamicVfxTris =
        groundAndFovTris +
        extractTris +
        dynShadowsAndHolesTris +
        peakCubeFxTris +
        peakRingTris +
        peakGrenadeAndBlastTris +
        campfireFlameTris +
        overlayAndLaserTris;

      const totalTris =
        staticTris +
        roofTris +
        doorTris +
        pBase.tris +
        petStats.tris +
        peakRegularEnemies * maxRegularEnemyTris +
        peakBossEnemies * maxBossTris +
        containerTris +
        totalBarrelTris +
        grassTris +
        realDynamicVfxTris;

      expect(
        totalTris,
        `${realMap.id} honest peak active triangles (${totalTris}) must be <= 55,000`,
      ).toBeLessThanOrEqual(55_000);

      staticWorld.dispose();
      biomeAtlas.dispose();
      for (const r of roofs) r.dispose();
    }

    // 5. Locked vault door has visible golden lock badge (0 shadow DC)
    const lockedRig = buildDoorRig(
      {
        id: 'vault_door',
        label: '金库门',
        x: 0,
        z: 0,
        halfW: 1.2,
        halfD: 0.2,
        height: 2.6,
        open: false,
        openAnim: 0,
        axis: 'x',
        lockedKeyId: 'port_key',
        unlocked: false,
      },
      bank,
    );
    expect(lockedRig.lockBadge).not.toBeNull();
    expect(lockedRig.lockBadge!.visible).toBe(true);
    expect(lockedRig.lockBadge!.castShadow).toBe(false);
    lockedRig.dispose();

    // 6. Hideout 5th station: Black-Market Merchant Goose Stall
    const stations = buildHideoutStations(
      [
        { id: 'st_merchant', kind: 'merchant', label: '黑市鹅', actionLabel: '黑市', x: -3.4, z: 2.6, radius: 2.3 },
      ],
      bank,
    );
    expect(stations.items.length).toBe(1);
    expect(stations.group.getObjectByName('hideout_merchant_goose')).toBeDefined();
    stations.dispose();

    unifiedContainers.baseGeo.dispose();
    unifiedContainers.lidGeo.dispose();
    pet.dispose();
    player.dispose();
    bank.dispose();
  });
});
