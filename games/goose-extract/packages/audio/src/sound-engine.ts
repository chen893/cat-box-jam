import type {
  BossTelegraphType,
  ContainerKind,
  FactionId,
  GroundSurface,
  ItemRarity,
  SimEvent,
  SurfaceMaterial,
  WeaponId,
} from '@goose-extract/core';

const MASTER_GAIN_DEFAULT = 0.85;
const MUTE_RAMP_TC = 0.015;
const MAX_CONCURRENT_HONKS = 2;
const MIN_HONK_INTERVAL_SEC = 0.38;
const HONK_PREEMPT_FADE_SEC = 0.025;
const NOISE_BUFFER_SEC = 2.0;
const BGM_HIDEOUT_VOLUME = 0.26;
const BGM_RAID_VOLUME = 0.22;
const EXTRACT_SFX_VOLUME = 0.55;

export type BgmMode = 'hideout' | 'raid' | null;

export interface SoundMediaUrls {
  readonly hideoutBgm?: string;
  readonly raidBgm?: string;
  readonly extractSfx?: string;
}

export interface MusicTrackHandle {
  play(): void;
  pause(): void;
  stop(): void;
  setLoop(loop: boolean): void;
  setVolume(volume: number): void;
  dispose(): void;
}

export interface AudioPlatformAdapter {
  createAudioContext(sampleRate: number): AudioContext | null;
  onVisibilityChange(listener: (hidden: boolean) => void): () => void;
  onAudioInterruption?(listener: (interrupted: boolean) => void): () => void;
  createMusicTrack?(url: string): MusicTrackHandle | null;
}

interface SpatialParams {
  gain: number;
  pan: number;
}

interface ActiveHonkVoice {
  isPlayer: boolean;
  startTime: number;
  endTime: number;
  envGain: GainNode;
  stopAt: (when: number) => void;
}

function createDefaultWebAudioPlatform(): AudioPlatformAdapter {
  const g = globalThis as Record<string, unknown>;
  return {
    createAudioContext(sampleRate: number): AudioContext | null {
      const Ctor = (g['AudioContext'] ?? g['webkitAudioContext']) as
        | (new (opts?: { sampleRate?: number }) => AudioContext)
        | undefined;
      if (typeof Ctor !== 'function') return null;
      try {
        return new Ctor({ sampleRate });
      } catch {
        try {
          return new Ctor();
        } catch {
          return null;
        }
      }
    },
    onVisibilityChange(): () => void {
      // Host shells (H5 web-host / WeChat wx-host) inject platform visibility listeners via AudioPlatformAdapter.
      return () => {};
    },
  };
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Pure WebAudio 44.1kHz procedural Foley & tactical spatial DSP engine
 * for 《暴躁大鹅摸金 (Goose Extract)》. Zero external audio assets.
 */
export class GooseAudioEngine {
  private readonly platform: AudioPlatformAdapter;
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private hidden = false;
  private interrupted = false;
  private unlocked = false;
  private disposed = false;

  // Cross-platform zero-DOM streaming music & celebratory extract SFX tracks (via AudioPlatformAdapter)
  private mediaUrls: SoundMediaUrls = {};
  private bgmMode: BgmMode = null;
  private hideoutBgmTrack: MusicTrackHandle | null = null;
  private hideoutBgmUrl: string | null = null;
  private raidBgmTrack: MusicTrackHandle | null = null;
  private raidBgmUrl: string | null = null;
  private extractSfxTrack: MusicTrackHandle | null = null;
  private extractSfxUrl: string | null = null;
  private activeBgmKey: 'hideout' | 'raid' | null = null;
  private bgmPlaying = false;

  private activeHonks: ActiveHonkVoice[] = [];
  private lastHonkTime = -10;
  private lastPlayerHonkTime = -10;
  private lastUiTickTime = -10;
  private lastFootstepWindowTime = -10;
  private footstepsInWindow = 0;

  private unsubVisibility: (() => void) | null = null;
  private unsubInterruption: (() => void) | null = null;

  constructor(platform?: AudioPlatformAdapter) {
    this.platform = platform ?? createDefaultWebAudioPlatform();
  }

  public setMediaUrls(urls: SoundMediaUrls): void {
    if (this.disposed) return;

    const nextHideout = urls.hideoutBgm || undefined;
    const nextRaid = urls.raidBgm || undefined;
    const nextExtract = urls.extractSfx || undefined;

    if (this.hideoutBgmTrack && this.hideoutBgmUrl !== (nextHideout ?? null)) {
      if (this.activeBgmKey === 'hideout') {
        this.activeBgmKey = null;
        this.bgmPlaying = false;
      }
      this.disposeTrack(this.hideoutBgmTrack);
      this.hideoutBgmTrack = null;
      this.hideoutBgmUrl = null;
    }

    if (this.raidBgmTrack && this.raidBgmUrl !== (nextRaid ?? null)) {
      if (this.activeBgmKey === 'raid') {
        this.activeBgmKey = null;
        this.bgmPlaying = false;
      }
      this.disposeTrack(this.raidBgmTrack);
      this.raidBgmTrack = null;
      this.raidBgmUrl = null;
    }

    if (this.extractSfxTrack && this.extractSfxUrl !== (nextExtract ?? null)) {
      this.disposeTrack(this.extractSfxTrack);
      this.extractSfxTrack = null;
      this.extractSfxUrl = null;
    }

    this.mediaUrls = {
      hideoutBgm: nextHideout,
      raidBgm: nextRaid,
      extractSfx: nextExtract,
    };

    this.syncBgmPlayback();
  }

  public setBgmMode(mode: BgmMode): void {
    if (this.disposed) return;
    if (this.bgmMode !== mode) {
      if (this.activeBgmKey !== null && this.activeBgmKey !== mode) {
        const prevTrack = this.getTrackByKey(this.activeBgmKey);
        if (prevTrack) {
          this.safeCall(() => prevTrack.stop());
        }
        this.activeBgmKey = null;
        this.bgmPlaying = false;
      }
      this.bgmMode = mode;
    }
    this.syncBgmPlayback();
  }

  public onHide(): void {
    if (this.disposed) return;
    this.hidden = true;
    this.applyMasterGain(true);
    this.pauseActiveBgm();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend?.().catch(() => {});
    }
  }

  public onShow(): void {
    if (this.disposed) return;
    this.hidden = false;
    this.applyMasterGain(true);
    if (this.ctx && !this.interrupted && !this.muted && this.ctx.state === 'suspended') {
      void this.ctx.resume?.().catch(() => {});
    }
    this.syncBgmPlayback();
  }

  public unlock(): void {
    if (this.disposed) return;
    this.unlocked = true;
    this.installPlatformListeners();

    const ctx = this.ensureContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {
          // Ignore autoplay rejection until the next direct user gesture.
        });
      }

      // Play a 1-sample silent buffer to reliably unlock Safari / WeChat WebView audio.
      try {
        const silentBuf = ctx.createBuffer(1, 1, ctx.sampleRate);
        const src = ctx.createBufferSource();
        src.buffer = silentBuf;
        src.connect(ctx.destination);
        src.start(0);
      } catch {
        // Non-fatal on restricted environments.
      }

      this.applyMasterGain(false);
    }

    this.syncBgmPlayback();
  }

  public setMuted(muted: boolean): void {
    if (this.muted === muted) return;
    this.muted = muted;
    this.applyMasterGain(true);
    if (this.muted) {
      this.pauseActiveBgm();
    } else {
      this.syncBgmPlayback();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public handleEvents(
    events: readonly SimEvent[],
    listenerX: number,
    listenerZ: number,
  ): void {
    if (this.disposed || this.muted || this.hidden || this.interrupted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) {
      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i];
        if (ev.type === 'run_ended' && ev.extracted) {
          this.tryPlayExtractMediaSfx();
        }
      }
      return;
    }

    for (let i = 0; i < events.length; i += 1) {
      const ev = events[i];
      switch (ev.type) {
        case 'shot_fired':
          if (ev.silenced) {
            this.playSilencedShot(
              ctx,
              ev.weaponId,
              ev.x,
              ev.z,
              ev.occluded,
              ev.isPlayer,
              listenerX,
              listenerZ,
            );
          } else if (ev.weaponId === 'pump_shotgun') {
            this.playPumpShotgunShot(ctx, ev.x, ev.z, ev.occluded, ev.isPlayer, listenerX, listenerZ);
          } else if (ev.weaponId === 'smg') {
            this.playSmgShot(ctx, ev.x, ev.z, ev.occluded, ev.isPlayer, listenerX, listenerZ);
          } else if (ev.weaponId === 'dmr') {
            this.playDmrShot(ctx, ev.x, ev.z, ev.occluded, ev.isPlayer, listenerX, listenerZ);
          } else {
            this.playShot(ctx, ev.faction, ev.x, ev.z, ev.occluded, ev.isPlayer, listenerX, listenerZ);
          }
          break;
        case 'dry_fire':
          this.playDryFire(ctx, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'hit_wall':
          this.playHitWall(ctx, ev.x, ev.z, ev.material, ev.isPlayer, listenerX, listenerZ);
          break;
        case 'hit_enemy':
          this.playHitEnemy(ctx, ev.x, ev.z, ev.crit, ev.killed, ev.isPlayer, listenerX, listenerZ);
          break;
        case 'hit_player':
          this.playHitPlayer(ctx);
          break;
        case 'armor_broken':
          this.playArmorBroken(ctx);
          break;
        case 'footstep':
          this.playFootstep(ctx, ev.faction, ev.x, ev.z, ev.surface, ev.occluded, listenerX, listenerZ);
          break;
        case 'goose_honk':
          this.playGooseHonk(
            ctx,
            ev.kind,
            ev.x,
            ev.z,
            ev.isPlayer,
            Boolean(ev.occluded),
            listenerX,
            listenerZ,
          );
          break;
        case 'dog_yelp':
          this.playDogYelp(ctx, ev.x, ev.z, ev.occluded, listenerX, listenerZ);
          break;
        case 'door_toggled':
          this.playDoorToggle(ctx, ev.open, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'door_unlocked':
          this.playDoorUnlocked(ctx, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'door_locked_deny':
          this.playDoorLockedDeny(ctx, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'container_opened':
          this.playContainerOpened(ctx, ev.kind, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'loot_revealed':
          this.playLootRevealed(ctx, ev.rarity);
          break;
        case 'loot_taken':
          this.playLootTaken(ctx, ev.rarity, ev.isCurrency);
          break;
        case 'barrel_exploded':
          this.playExplosion(ctx, ev.x, ev.z, ev.radius, true, listenerX, listenerZ);
          break;
        case 'grenade_thrown':
          this.playGrenadeThrown(ctx, ev.x, ev.z, ev.ownerFaction === 'player', listenerX, listenerZ);
          break;
        case 'grenade_exploded':
          this.playExplosion(ctx, ev.x, ev.z, ev.radius, false, listenerX, listenerZ);
          break;
        case 'boss_telegraph':
          this.playBossTelegraph(ctx, ev.telegraphType, ev.x, ev.z, listenerX, listenerZ);
          break;
        case 'boss_defeated':
          this.playBossDefeated(ctx);
          break;
        case 'storm_phase':
          this.playStormRumble(ctx, ev.intensity);
          break;
        case 'player_roll':
          this.playPlayerRoll(ctx);
          break;
        case 'player_heal':
          this.playPlayerHeal(ctx);
          break;
        case 'reload_start':
          this.playReloadStart(ctx);
          break;
        case 'reload_done':
          this.playReloadDone(ctx);
          break;
        case 'extract_tick':
          this.playExtractTick(ctx, ev.secondsLeft);
          break;
        case 'upgrade_stamp':
          this.playUpgradeStamp(ctx);
          break;
        case 'cash_sell':
          this.playCashSell(ctx, ev.amount);
          break;
        case 'run_ended':
          if (ev.extracted && this.tryPlayExtractMediaSfx()) {
            break;
          }
          this.playRunEnded(ctx, ev.extracted);
          break;
      }
    }
  }

  public playUiTick(): void {
    if (this.disposed || this.muted || this.hidden || this.interrupted) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxBus) return;

    const now = ctx.currentTime;
    if (now - this.lastUiTickTime < 0.03) return;
    this.lastUiTickTime = now;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(1020, now + 0.018);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);

    osc.connect(gain);
    gain.connect(this.sfxBus);
    osc.start(now);
    osc.stop(now + 0.028);

    // Subtle crisp tactile click transient
    this.spawnNoiseBurst(ctx, this.sfxBus, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.01,
      gain: 0.06,
      filterType: 'bandpass',
      frequency: 3400,
      q: 2.2,
      attack: 0.001,
    });
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.unsubVisibility) {
      this.unsubVisibility();
      this.unsubVisibility = null;
    }
    if (this.unsubInterruption) {
      this.unsubInterruption();
      this.unsubInterruption = null;
    }

    // Cleanly stop & dispose all platform music / extract SFX tracks
    this.disposeTrack(this.hideoutBgmTrack);
    this.hideoutBgmTrack = null;
    this.hideoutBgmUrl = null;
    this.disposeTrack(this.raidBgmTrack);
    this.raidBgmTrack = null;
    this.raidBgmUrl = null;
    this.disposeTrack(this.extractSfxTrack);
    this.extractSfxTrack = null;
    this.extractSfxUrl = null;
    this.activeBgmKey = null;
    this.bgmPlaying = false;
    this.bgmMode = null;

    const now = this.ctx ? this.ctx.currentTime : 0;
    for (let i = 0; i < this.activeHonks.length; i += 1) {
      try {
        this.activeHonks[i].stopAt(now + 0.005);
      } catch {
        // Ignore already-stopped nodes.
      }
    }
    this.activeHonks = [];

    if (this.sfxBus) {
      try {
        this.sfxBus.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    if (this.compressor) {
      try {
        this.compressor.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore disconnect errors.
      }
    }

    if (this.ctx) {
      const ctxToClose = this.ctx;
      this.ctx = null;
      this.sfxBus = null;
      this.compressor = null;
      this.masterGain = null;
      this.whiteNoiseBuffer = null;
      this.pinkNoiseBuffer = null;
      void ctxToClose.close().catch(() => {
        // Ignore close errors in headless/suspended browsers.
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Context & Master Bus Setup
  // ---------------------------------------------------------------------------

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;

    const ctx = this.platform.createAudioContext(44100);
    if (!ctx) return null;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1.0;

    // Master bus protection: fast punchy limiter/compressor to prevent clipping (graceful fallback if unavailable)
    let masterIn: AudioNode = sfxBus;
    let compressor: DynamicsCompressorNode | null = null;
    if (typeof ctx.createDynamicsCompressor === 'function') {
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-14, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.14, ctx.currentTime);
      sfxBus.connect(compressor);
      masterIn = compressor;
    }

    const masterGain = ctx.createGain();
    const initialGain = this.muted || this.hidden || this.interrupted ? 0 : MASTER_GAIN_DEFAULT;
    masterGain.gain.setValueAtTime(initialGain, ctx.currentTime);

    masterIn.connect(masterGain);
    masterGain.connect(ctx.destination);

    this.ctx = ctx;
    this.sfxBus = sfxBus;
    this.compressor = compressor;
    this.masterGain = masterGain;

    this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(ctx, NOISE_BUFFER_SEC);
    this.pinkNoiseBuffer = this.createPinkNoiseBuffer(ctx, NOISE_BUFFER_SEC);

    this.installPlatformListeners();
    return ctx;
  }

  private installPlatformListeners(): void {
    if (!this.unsubVisibility) {
      this.unsubVisibility = this.platform.onVisibilityChange((hidden) => {
        if (hidden) {
          this.onHide();
        } else {
          this.onShow();
        }
      });
    }
    if (!this.unsubInterruption && typeof this.platform.onAudioInterruption === 'function') {
      this.unsubInterruption = this.platform.onAudioInterruption((interrupted) => {
        this.interrupted = interrupted;
        this.applyMasterGain(true);
        if (this.interrupted) {
          this.pauseActiveBgm();
          if (this.ctx && this.ctx.state === 'running') {
            void this.ctx.suspend?.().catch(() => {});
          }
        } else {
          if (this.ctx && !this.hidden && !this.muted && this.ctx.state === 'suspended') {
            void this.ctx.resume?.().catch(() => {});
          }
          this.syncBgmPlayback();
        }
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Streaming BGM & Extract SFX Track Management (Zero-DOM via Platform Adapter)
  // ---------------------------------------------------------------------------

  private safeCall(fn: () => void): void {
    try {
      fn();
    } catch {
      // Ignore platform audio playback errors on restricted hosts.
    }
  }

  private disposeTrack(track: MusicTrackHandle | null): void {
    if (!track) return;
    this.safeCall(() => track.stop());
    this.safeCall(() => track.dispose());
  }

  private getTrackByKey(key: 'hideout' | 'raid'): MusicTrackHandle | null {
    return key === 'hideout' ? this.hideoutBgmTrack : this.raidBgmTrack;
  }

  private ensureBgmTrack(mode: 'hideout' | 'raid'): MusicTrackHandle | null {
    const createTrack = this.platform.createMusicTrack;
    if (typeof createTrack !== 'function') return null;

    if (mode === 'hideout') {
      const url = this.mediaUrls.hideoutBgm;
      if (!url) return null;
      if (!this.hideoutBgmTrack || this.hideoutBgmUrl !== url) {
        this.disposeTrack(this.hideoutBgmTrack);
        const created = createTrack(url);
        this.hideoutBgmTrack = created;
        this.hideoutBgmUrl = created ? url : null;
      }
      return this.hideoutBgmTrack;
    }

    const url = this.mediaUrls.raidBgm;
    if (!url) return null;
    if (!this.raidBgmTrack || this.raidBgmUrl !== url) {
      this.disposeTrack(this.raidBgmTrack);
      const created = createTrack(url);
      this.raidBgmTrack = created;
      this.raidBgmUrl = created ? url : null;
    }
    return this.raidBgmTrack;
  }

  private pauseActiveBgm(): void {
    if (!this.bgmPlaying || !this.activeBgmKey) return;
    const track = this.getTrackByKey(this.activeBgmKey);
    if (track) {
      this.safeCall(() => track.pause());
    }
    this.bgmPlaying = false;
  }

  private syncBgmPlayback(): void {
    if (this.disposed) return;

    if (!this.bgmMode) {
      if (this.activeBgmKey) {
        const track = this.getTrackByKey(this.activeBgmKey);
        if (track) {
          this.safeCall(() => track.stop());
        }
        this.activeBgmKey = null;
      }
      this.bgmPlaying = false;
      return;
    }

    if (!this.unlocked || this.muted || this.hidden || this.interrupted) {
      this.pauseActiveBgm();
      return;
    }

    const targetMode = this.bgmMode;
    if (this.activeBgmKey && this.activeBgmKey !== targetMode) {
      const prevTrack = this.getTrackByKey(this.activeBgmKey);
      if (prevTrack) {
        this.safeCall(() => prevTrack.stop());
      }
      this.activeBgmKey = null;
      this.bgmPlaying = false;
    }

    const track = this.ensureBgmTrack(targetMode);
    if (!track) return;

    const targetVol = targetMode === 'hideout' ? BGM_HIDEOUT_VOLUME : BGM_RAID_VOLUME;
    if (!this.bgmPlaying || this.activeBgmKey !== targetMode) {
      this.safeCall(() => {
        track.setLoop(true);
        track.setVolume(targetVol);
        track.play();
      });
      this.activeBgmKey = targetMode;
      this.bgmPlaying = true;
    }
  }

  private tryPlayExtractMediaSfx(): boolean {
    const url = this.mediaUrls.extractSfx;
    const createTrack = this.platform.createMusicTrack;
    if (!url || typeof createTrack !== 'function') return false;

    if (!this.extractSfxTrack || this.extractSfxUrl !== url) {
      this.disposeTrack(this.extractSfxTrack);
      const created = createTrack(url);
      this.extractSfxTrack = created;
      this.extractSfxUrl = created ? url : null;
    }
    if (!this.extractSfxTrack) return false;

    const track = this.extractSfxTrack;
    this.safeCall(() => {
      track.stop();
      track.setLoop(false);
      track.setVolume(EXTRACT_SFX_VOLUME);
      track.play();
    });
    return true;
  }

  private applyMasterGain(smooth: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.muted || this.hidden || this.interrupted ? 0 : MASTER_GAIN_DEFAULT;
    this.masterGain.gain.cancelScheduledValues(now);
    if (smooth) {
      this.masterGain.gain.setTargetAtTime(target, now, MUTE_RAMP_TC);
    } else {
      this.masterGain.gain.setValueAtTime(target, now);
    }
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Paul Kellet's refined 7-stage pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = clamp(pink * 0.11, -1, 1);
    }
    return buffer;
  }

  // ---------------------------------------------------------------------------
  // Spatialization & Utility Primitives
  // ---------------------------------------------------------------------------

  private computeSpatial(
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
    refDist: number,
    maxDist: number,
    isPlayer: boolean,
  ): SpatialParams | null {
    if (isPlayer) {
      return { gain: 1.0, pan: 0 };
    }
    const dx = x - listenerX;
    const dz = z - listenerZ;
    const dist = Math.hypot(dx, dz);
    if (dist >= maxDist) return null;

    const falloff = 1 / (1 + Math.pow(dist / refDist, 1.45));
    const edgeFade = clamp((maxDist - dist) / (maxDist * 0.22), 0, 1);
    const gain = falloff * edgeFade;
    if (gain < 0.008) return null;

    const pan = clamp(dx / 11.5, -0.88, 0.88);
    return { gain, pan };
  }

  private createSpatialOut(
    ctx: AudioContext,
    gainLevel: number,
    pan: number,
    occlusionLowpassHz: number | null,
    occlusionQ = 0.8,
  ): GainNode {
    const bus = this.sfxBus!;
    const voiceIn = ctx.createGain();
    voiceIn.gain.setValueAtTime(Math.max(0.0001, gainLevel), ctx.currentTime);

    let tailNode: AudioNode = voiceIn;

    if (occlusionLowpassHz !== null) {
      // Primary wall muffle filter (e.g. 580Hz, Q=0.8 for gunshots — M2 blind test core)
      const wallLpf = ctx.createBiquadFilter();
      wallLpf.type = 'lowpass';
      wallLpf.frequency.setValueAtTime(occlusionLowpassHz, ctx.currentTime);
      wallLpf.Q.setValueAtTime(occlusionQ, ctx.currentTime);
      tailNode.connect(wallLpf);
      tailNode = wallLpf;

      // Secondary gentle roll-off simulates 24dB/oct solid masonry/metal transmission
      const wallSlope = ctx.createBiquadFilter();
      wallSlope.type = 'lowpass';
      wallSlope.frequency.setValueAtTime(occlusionLowpassHz * 1.55, ctx.currentTime);
      wallSlope.Q.setValueAtTime(0.65, ctx.currentTime);
      tailNode.connect(wallSlope);
      tailNode = wallSlope;
    }

    if (
      typeof ctx.createStereoPanner === 'function' &&
      (Math.abs(pan) > 0.005 || occlusionLowpassHz !== null)
    ) {
      try {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clamp(pan, -1, 1), ctx.currentTime);
        tailNode.connect(panner);
        panner.connect(bus);
      } catch {
        // Safe mono fallback when StereoPannerNode is unavailable on restricted MiniGame runtimes
        tailNode.connect(bus);
      }
    } else {
      tailNode.connect(bus);
    }

    return voiceIn;
  }

  private spawnNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    buffer: AudioBuffer | null,
    opts: {
      startTime: number;
      duration: number;
      gain: number;
      filterType?: BiquadFilterType;
      frequency?: number;
      endFrequency?: number;
      q?: number;
      attack?: number;
      playbackRate?: number;
    },
  ): void {
    if (!buffer || opts.gain <= 0.0001) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (opts.playbackRate) {
      src.playbackRate.setValueAtTime(opts.playbackRate, opts.startTime);
    }

    const env = ctx.createGain();
    const atk = opts.attack ?? 0.002;
    const t0 = opts.startTime;
    const tEnd = t0 + opts.duration;

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(opts.gain, t0 + Math.min(atk, opts.duration * 0.45));
    env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    if (opts.filterType && opts.frequency !== undefined) {
      const flt = ctx.createBiquadFilter();
      flt.type = opts.filterType;
      flt.frequency.setValueAtTime(clamp(opts.frequency, 20, 20000), t0);
      if (opts.endFrequency !== undefined) {
        flt.frequency.exponentialRampToValueAtTime(clamp(opts.endFrequency, 20, 20000), tEnd);
      }
      if (opts.q !== undefined) {
        flt.Q.setValueAtTime(opts.q, t0);
      }
      src.connect(flt);
      flt.connect(env);
    } else {
      src.connect(env);
    }

    env.connect(dest);

    const maxOffset = Math.max(0, buffer.duration - opts.duration - 0.05);
    const offset = maxOffset > 0 ? Math.random() * maxOffset : 0;
    src.start(t0, offset, opts.duration + 0.02);
    src.stop(tEnd + 0.015);
  }

  private spawnTone(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      type: OscillatorType;
      startTime: number;
      duration: number;
      startFreq: number;
      endFreq?: number;
      gain: number;
      attack?: number;
    },
  ): void {
    if (opts.gain <= 0.0001) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const t0 = opts.startTime;
    const tEnd = t0 + opts.duration;
    const atk = opts.attack ?? 0.002;

    osc.type = opts.type;
    osc.frequency.setValueAtTime(clamp(opts.startFreq, 20, 20000), t0);
    if (opts.endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(clamp(opts.endFreq, 20, 20000), tEnd);
    }

    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(opts.gain, t0 + Math.min(atk, opts.duration * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    osc.connect(env);
    env.connect(dest);
    osc.start(t0);
    osc.stop(tEnd + 0.015);
  }

  // ---------------------------------------------------------------------------
  // 1. Three-Layer Gunshot + Spatial Wall Occlusion (M2 Blind Listening Core)
  // ---------------------------------------------------------------------------

  private playShot(
    ctx: AudioContext,
    faction: FactionId,
    x: number,
    z: number,
    occluded: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8.5, 36, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    // Per-shot ±4% micro pitch randomization prevents mechanical repetition.
    const factionBias = faction === 'guard_goose' ? 0.95 : faction === 'stray_dog' ? 1.05 : 1.0;
    const pitchMult = factionBias * randRange(0.96, 1.04);

    // Slight loudness compensation when occluded so even at equal perceived loudness
    // the 580Hz Q=0.8 muffle vs crisp 2.5kHz direct crack is instantly unmistakable.
    const baseGain = (isPlayer ? 0.82 : 0.72 * spatial.gain) * (occluded ? 0.86 : 1.0);
    const voiceIn = this.createSpatialOut(
      ctx,
      baseGain,
      spatial.pan,
      occluded ? 580 : null,
      0.8,
    );

    // Layer 1: Transient (0~18ms) — crisp 2.5kHz bandpass white noise crack + mechanical snap
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.018,
      gain: occluded ? 0.42 : 0.92,
      filterType: 'bandpass',
      frequency: 2500 * pitchMult,
      q: 1.35,
      attack: 0.001,
    });
    if (!occluded) {
      // High-end air crack (vanishes completely behind walls, amplifying direct vs occluded contrast)
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now,
        duration: 0.012,
        gain: 0.42,
        filterType: 'highpass',
        frequency: 4200 * pitchMult,
        q: 0.8,
        attack: 0.001,
      });
    }

    // Layer 2: Body (10~85ms) — chest-thump sine 165Hz -> 48Hz
    const bodyOsc = ctx.createOscillator();
    const bodyEnv = ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(165 * pitchMult, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(48 * pitchMult, now + 0.085);

    bodyEnv.gain.setValueAtTime(0.0001, now);
    bodyEnv.gain.linearRampToValueAtTime(occluded ? 0.95 : 0.78, now + 0.008);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.088);

    bodyOsc.connect(bodyEnv);
    bodyEnv.connect(voiceIn);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.095);

    // Subtle punchy mid-low transient harmonic (adds short-rifle bark)
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.036,
      startFreq: 310 * pitchMult,
      endFreq: 95 * pitchMult,
      gain: 0.28,
      attack: 0.002,
    });

    // Layer 3: Tail (60~220ms) — outdoor alley decay reflection
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.02,
      duration: 0.2,
      gain: occluded ? 0.34 : 0.44,
      filterType: 'bandpass',
      frequency: (occluded ? 420 : 1050) * pitchMult,
      endFrequency: (occluded ? 240 : 520) * pitchMult,
      q: 0.75,
      attack: 0.04,
    });
  }

  /**
   * Short-Barrel Pump Shotgun 3-Layer 3A Boom + 170ms Delayed Metallic "Ka-Chak" Pump Action:
   * - Layer 1: Heavy sub-low chest impact (128Hz -> 34Hz sine + 220Hz -> 58Hz triangle)
   * - Layer 2: Wide-band explosive blast (white + pink broadband cannon roar + alley tail)
   * - Layer 3: Delayed +170ms crisp metallic pump-action rack ("ka" pull at +170ms, "chak" lock at +255ms)
   */
  private playPumpShotgunShot(
    ctx: AudioContext,
    x: number,
    z: number,
    occluded: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 10.5, 42, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitchMult = randRange(0.96, 1.04);
    const baseGain = (isPlayer ? 0.94 : 0.80 * spatial.gain) * (occluded ? 0.88 : 1.0);
    const voiceIn = this.createSpatialOut(
      ctx,
      baseGain,
      spatial.pan,
      occluded ? 580 : null,
      0.8,
    );

    // Layer 1: Heavy Sub-Low Chest Thump (0~165ms) — deep 12-gauge punch
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.165,
      startFreq: 128 * pitchMult,
      endFreq: 34 * pitchMult,
      gain: occluded ? 1.0 : 0.94,
      attack: 0.004,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.092,
      startFreq: 220 * pitchMult,
      endFreq: 58 * pitchMult,
      gain: 0.56,
      attack: 0.002,
    });

    // Layer 2: Broadband Cannon Blast + Heavy Outdoor Tail (0~290ms)
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.068,
      gain: occluded ? 0.58 : 0.98,
      filterType: 'bandpass',
      frequency: 1180 * pitchMult,
      endFrequency: 420 * pitchMult,
      q: 0.65,
      attack: 0.001,
    });
    if (!occluded) {
      // Crisp wide muzzle air-tear crack
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now,
        duration: 0.026,
        gain: 0.56,
        filterType: 'highpass',
        frequency: 3200 * pitchMult,
        q: 0.7,
        attack: 0.001,
      });
    }
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.018,
      duration: 0.275,
      gain: occluded ? 0.46 : 0.62,
      filterType: 'bandpass',
      frequency: (occluded ? 340 : 680) * pitchMult,
      endFrequency: (occluded ? 160 : 210) * pitchMult,
      q: 0.6,
      attack: 0.015,
    });

    // Layer 3: +170ms Delayed Crisp Metallic Pump-Action Rack ("Ka-Chak")
    const rackPull = now + 0.17;
    const rackPush = now + 0.255;
    const mechGain = isPlayer ? 0.72 : 0.42;

    // Beat A (+170ms): Forend slide back ("Ka")
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: rackPull,
      duration: 0.032,
      gain: mechGain * 0.55,
      filterType: 'bandpass',
      frequency: 3100 * pitchMult,
      endFrequency: 2250 * pitchMult,
      q: 2.4,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: rackPull,
      duration: 0.028,
      startFreq: 1680 * pitchMult,
      endFreq: 1120 * pitchMult,
      gain: mechGain * 0.42,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: rackPull + 0.006,
      duration: 0.032,
      startFreq: 920 * pitchMult,
      endFreq: 640 * pitchMult,
      gain: mechGain * 0.28,
      attack: 0.001,
    });

    // Beat B (+255ms): Forend slam forward & breech lock ("Chak")
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: rackPush,
      duration: 0.028,
      gain: mechGain * 0.62,
      filterType: 'bandpass',
      frequency: 3850 * pitchMult,
      endFrequency: 2800 * pitchMult,
      q: 2.6,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: rackPush,
      duration: 0.026,
      startFreq: 2150 * pitchMult,
      endFreq: 1420 * pitchMult,
      gain: mechGain * 0.48,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: rackPush + 0.004,
      duration: 0.042,
      startFreq: 480 * pitchMult,
      endFreq: 260 * pitchMult,
      gain: mechGain * 0.36,
      attack: 0.001,
    });
  }

  /**
   * Compact Tactical SMG: crisp high-cadence tight snap with short 95ms urban pop.
   */
  private playSmgShot(
    ctx: AudioContext,
    x: number,
    z: number,
    occluded: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8.0, 32, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitchMult = randRange(0.96, 1.05);
    const baseGain = (isPlayer ? 0.72 : 0.62 * spatial.gain) * (occluded ? 0.84 : 1.0);
    const voiceIn = this.createSpatialOut(ctx, baseGain, spatial.pan, occluded ? 580 : null, 0.8);

    // Crisp bright 3.1kHz rapid bolt-crack transient
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.014,
      gain: occluded ? 0.38 : 0.84,
      filterType: 'bandpass',
      frequency: 3150 * pitchMult,
      q: 1.5,
      attack: 0.001,
    });
    // Tight punchy mid-low pop (215Hz -> 76Hz)
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.052,
      startFreq: 215 * pitchMult,
      endFreq: 76 * pitchMult,
      gain: 0.64,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.024,
      startFreq: 440 * pitchMult,
      endFreq: 160 * pitchMult,
      gain: 0.28,
      attack: 0.001,
    });
    // Compact urban tail (95ms)
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.012,
      duration: 0.095,
      gain: occluded ? 0.24 : 0.34,
      filterType: 'bandpass',
      frequency: (occluded ? 420 : 1280) * pitchMult,
      endFrequency: (occluded ? 240 : 620) * pitchMult,
      q: 0.85,
      attack: 0.012,
    });
  }

  /**
   * Precision Marksman DMR: thunderous supersonic whip crack + deep 142Hz->36Hz punch + 320ms canyon tail.
   */
  private playDmrShot(
    ctx: AudioContext,
    x: number,
    z: number,
    occluded: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 11.5, 46, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitchMult = randRange(0.97, 1.03);
    const baseGain = (isPlayer ? 0.92 : 0.82 * spatial.gain) * (occluded ? 0.88 : 1.0);
    const voiceIn = this.createSpatialOut(ctx, baseGain, spatial.pan, occluded ? 580 : null, 0.8);

    // Layer 1: Supersonic high-velocity crack
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.026,
      gain: occluded ? 0.48 : 0.96,
      filterType: 'bandpass',
      frequency: 2850 * pitchMult,
      q: 1.2,
      attack: 0.001,
    });
    if (!occluded) {
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now,
        duration: 0.018,
        gain: 0.62,
        filterType: 'highpass',
        frequency: 4500 * pitchMult,
        q: 0.7,
        attack: 0.001,
      });
    }
    // Layer 2: Deep heavy 7.62mm chest thump (142Hz -> 36Hz) + crisp brass bolt slap
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.145,
      startFreq: 142 * pitchMult,
      endFreq: 36 * pitchMult,
      gain: 0.92,
      attack: 0.003,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.064,
      startFreq: 270 * pitchMult,
      endFreq: 78 * pitchMult,
      gain: 0.44,
      attack: 0.002,
    });
    // Layer 3: Resonant long outdoor marksman echo tail (320ms)
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.024,
      duration: 0.32,
      gain: occluded ? 0.36 : 0.54,
      filterType: 'bandpass',
      frequency: (occluded ? 380 : 960) * pitchMult,
      endFrequency: (occluded ? 180 : 320) * pitchMult,
      q: 0.7,
      attack: 0.022,
    });
  }

  /**
   * Suppressed ("pff-thup") silenced shot: muffled low gas puff + mechanical bolt action click (no harsh crack!).
   */
  private playSilencedShot(
    ctx: AudioContext,
    weaponId: WeaponId | undefined,
    x: number,
    z: number,
    occluded: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 5.5, 20, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitchMult = randRange(0.95, 1.05);
    const isHeavy = weaponId === 'dmr' || weaponId === 'pump_shotgun';
    const baseGain = (isPlayer ? 0.56 : 0.44 * spatial.gain) * (occluded ? 0.72 : 1.0);
    const voiceIn = this.createSpatialOut(ctx, baseGain, spatial.pan, occluded ? 480 : 1050, 0.75);

    // Muffled sub-sonic gas puff ("pff")
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: isHeavy ? 0.075 : 0.052,
      gain: 0.68,
      filterType: 'bandpass',
      frequency: (isHeavy ? 720 : 920) * pitchMult,
      endFrequency: 310 * pitchMult,
      q: 1.2,
      attack: 0.002,
    });
    // Soft damped thump ("thup")
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: isHeavy ? 0.075 : 0.05,
      startFreq: (isHeavy ? 128 : 152) * pitchMult,
      endFreq: 48 * pitchMult,
      gain: 0.56,
      attack: 0.002,
    });
    // Crisp tiny mechanical bolt cycle tick (+12ms)
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.012,
      duration: 0.018,
      startFreq: 1850 * pitchMult,
      endFreq: 1200 * pitchMult,
      gain: 0.28,
      attack: 0.001,
    });
  }

  /** Crisp dry-fire metallic firing-pin click on empty magazine (F3) */
  private playDryFire(
    ctx: AudioContext,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 20, true);
    if (!spatial) return;

    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.62, spatial.pan, null);

    // Sharp metallic striker snap
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.015,
      startFreq: 2850,
      endFreq: 1750,
      gain: 0.48,
      attack: 0.001,
    });
    // High-passed mechanical click burst
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.012,
      gain: 0.42,
      filterType: 'highpass',
      frequency: 4200,
      q: 1.4,
      attack: 0.001,
    });
    // Subtle receiver spring rebound 14ms later
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.014,
      duration: 0.018,
      startFreq: 980,
      endFreq: 680,
      gain: 0.22,
      attack: 0.001,
    });
  }

  // ---------------------------------------------------------------------------
  // 2. Hit Wall vs Hit Enemy (V6 / M1 Instant 1ms Distinction)
  // ---------------------------------------------------------------------------

  private playHitWall(
    ctx: AudioContext,
    x: number,
    z: number,
    material: SurfaceMaterial,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 9, 28, false);
    if (!spatial) return;

    const now = ctx.currentTime;
    const gainBoost = isPlayer ? 1.15 : 0.72;
    const voiceIn = this.createSpatialOut(ctx, clamp(spatial.gain * gainBoost, 0.05, 1.0), spatial.pan, null);
    const pitch = randRange(0.94, 1.06);

    switch (material) {
      case 'metal': {
        // Crisp metallic ricochet ping: 1800Hz + 2750Hz fast-decaying inharmonic clang
        this.spawnTone(ctx, voiceIn, {
          type: 'triangle',
          startTime: now,
          duration: 0.135,
          startFreq: 1800 * pitch,
          endFreq: 1710 * pitch,
          gain: 0.46,
          attack: 0.001,
        });
        this.spawnTone(ctx, voiceIn, {
          type: 'sine',
          startTime: now,
          duration: 0.095,
          startFreq: 2750 * pitch,
          endFreq: 2640 * pitch,
          gain: 0.36,
          attack: 0.001,
        });
        // Short bright spark crack
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now,
          duration: 0.016,
          gain: 0.4,
          filterType: 'bandpass',
          frequency: 4400 * pitch,
          q: 2.0,
          attack: 0.001,
        });
        break;
      }

      case 'brick': {
        // Dry crumbling stone/brick thud + grit debris tick
        this.spawnTone(ctx, voiceIn, {
          type: 'triangle',
          startTime: now,
          duration: 0.04,
          startFreq: 230 * pitch,
          endFreq: 95 * pitch,
          gain: 0.42,
          attack: 0.001,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now,
          duration: 0.048,
          gain: 0.52,
          filterType: 'bandpass',
          frequency: 1350 * pitch,
          endFrequency: 720 * pitch,
          q: 1.7,
          attack: 0.001,
        });
        // Secondary stone chip debris scatter
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now + 0.026,
          duration: 0.028,
          gain: 0.22,
          filterType: 'bandpass',
          frequency: 2400 * pitch,
          q: 2.2,
          attack: 0.002,
        });
        break;
      }

      case 'wood': {
        // Low hollow wooden knock + brief splinter snap
        this.spawnTone(ctx, voiceIn, {
          type: 'triangle',
          startTime: now,
          duration: 0.055,
          startFreq: 330 * pitch,
          endFreq: 145 * pitch,
          gain: 0.48,
          attack: 0.001,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now,
          duration: 0.042,
          gain: 0.44,
          filterType: 'bandpass',
          frequency: 760 * pitch,
          q: 1.8,
          attack: 0.001,
        });
        break;
      }

      case 'earth': {
        // Muted low sandbag/earth thud
        this.spawnTone(ctx, voiceIn, {
          type: 'sine',
          startTime: now,
          duration: 0.06,
          startFreq: 155 * pitch,
          endFreq: 58 * pitch,
          gain: 0.5,
          attack: 0.002,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now,
          duration: 0.065,
          gain: 0.42,
          filterType: 'lowpass',
          frequency: 620 * pitch,
          q: 0.8,
          attack: 0.002,
        });
        break;
      }
    }
  }

  private playHitEnemy(
    ctx: AudioContext,
    x: number,
    z: number,
    crit: boolean,
    killed: boolean,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 12, 34, false);
    if (!spatial && !isPlayer) return;

    const now = ctx.currentTime;
    const pan = spatial ? spatial.pan * (isPlayer ? 0.5 : 1.0) : 0;
    const baseGain = isPlayer ? 0.88 : (spatial ? spatial.gain * 0.55 : 0);
    if (baseGain <= 0.01) return;

    const voiceIn = this.createSpatialOut(ctx, baseGain, pan, null);
    const pitch = randRange(0.95, 1.05);

    // Core fleshy impact: 280Hz -> 110Hz punch + soft muted slap
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.056,
      startFreq: 280 * pitch,
      endFreq: 110 * pitch,
      gain: 0.62,
      attack: 0.001,
    });
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.028,
      gain: 0.34,
      filterType: 'bandpass',
      frequency: 880 * pitch,
      q: 1.2,
      attack: 0.001,
    });

    // Crit hit: ultra-satisfying crisp high DING (1480Hz + 2220Hz)
    if (crit) {
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now,
        duration: 0.19,
        startFreq: 1480,
        endFreq: 1472,
        gain: 0.48,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.003,
        duration: 0.15,
        startFreq: 2220,
        endFreq: 2210,
        gain: 0.34,
        attack: 0.001,
      });
    }

    // Killed: deep weighty finishing knock
    if (killed) {
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.018,
        duration: 0.115,
        startFreq: 148,
        endFreq: 44,
        gain: 0.65,
        attack: 0.002,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + 0.018,
        duration: 0.045,
        startFreq: 420,
        endFreq: 190,
        gain: 0.24,
        attack: 0.001,
      });
    }
  }

  private playHitPlayer(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.85, 0, null);

    // Visceral low body hit + steel helmet dull clonk
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.12,
      startFreq: 135,
      endFreq: 42,
      gain: 0.72,
      attack: 0.002,
    });
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.055,
      gain: 0.42,
      filterType: 'bandpass',
      frequency: 520,
      q: 1.4,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.045,
      startFreq: 780,
      endFreq: 520,
      gain: 0.2,
      attack: 0.001,
    });
  }

  // ---------------------------------------------------------------------------
  // 3. Three+ Material Footsteps + Occluded Wall Muffle
  // ---------------------------------------------------------------------------

  private playFootstep(
    ctx: AudioContext,
    faction: FactionId,
    x: number,
    z: number,
    surface: GroundSurface,
    occluded: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const isPlayer = faction === 'player';
    const now = ctx.currentTime;

    // Gentle per-window cap to prevent noisy footstep chorus when several AI patrol together.
    if (!isPlayer) {
      if (now - this.lastFootstepWindowTime > 0.045) {
        this.lastFootstepWindowTime = now;
        this.footstepsInWindow = 0;
      }
      if (this.footstepsInWindow >= 3) return;
      this.footstepsInWindow += 1;
    }

    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 5.5, 18, isPlayer);
    if (!spatial) return;

    const baseGain = isPlayer ? 0.28 : spatial.gain * (occluded ? 0.28 : 0.36);
    const voiceIn = this.createSpatialOut(
      ctx,
      baseGain,
      spatial.pan,
      occluded ? 480 : null,
      0.75,
    );
    const pitch = randRange(0.92, 1.08);

    switch (surface) {
      case 'grass': {
        // Soft pink noise rustle
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now,
          duration: 0.068,
          gain: 0.52,
          filterType: 'bandpass',
          frequency: 1550 * pitch,
          endFrequency: 980 * pitch,
          q: 0.85,
          attack: 0.012,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now,
          duration: 0.045,
          gain: 0.3,
          filterType: 'lowpass',
          frequency: 240 * pitch,
          q: 0.7,
          attack: 0.006,
        });
        break;
      }

      case 'asphalt': {
        // Crisp short step + subtle goose webbed-foot pat
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now,
          duration: 0.026,
          gain: 0.36,
          filterType: 'bandpass',
          frequency: 1950 * pitch,
          q: 1.4,
          attack: 0.002,
        });
        // Subtle webbed-foot pat (for geese) vs crisp paw tap (for dogs)
        if (faction !== 'stray_dog') {
          this.spawnTone(ctx, voiceIn, {
            type: 'sine',
            startTime: now,
            duration: 0.032,
            startFreq: 370 * pitch,
            endFreq: 215 * pitch,
            gain: 0.32,
            attack: 0.002,
          });
        } else {
          this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
            startTime: now + 0.004,
            duration: 0.016,
            gain: 0.25,
            filterType: 'bandpass',
            frequency: 3100 * pitch,
            q: 2.0,
            attack: 0.001,
          });
        }
        break;
      }

      case 'dirt': {
        // Dry earthy crunch
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now,
          duration: 0.055,
          gain: 0.48,
          filterType: 'bandpass',
          frequency: 1120 * pitch,
          q: 1.0,
          attack: 0.006,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now + 0.006,
          duration: 0.025,
          gain: 0.18,
          filterType: 'bandpass',
          frequency: 2700 * pitch,
          q: 1.8,
          attack: 0.002,
        });
        break;
      }

      case 'indoor': {
        // Crisp step + 240Hz hollow room cavity resonance & early reflection
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now,
          duration: 0.022,
          gain: 0.32,
          filterType: 'bandpass',
          frequency: 1350 * pitch,
          q: 1.5,
          attack: 0.002,
        });
        this.spawnTone(ctx, voiceIn, {
          type: 'sine',
          startTime: now,
          duration: 0.095,
          startFreq: 240 * pitch,
          endFreq: 224 * pitch,
          gain: 0.38,
          attack: 0.004,
        });
        this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
          startTime: now + 0.028,
          duration: 0.065,
          gain: 0.22,
          filterType: 'bandpass',
          frequency: 240 * pitch,
          q: 2.6,
          attack: 0.008,
        });
        break;
      }

      case 'ice': {
        // Crisp high-frequency frozen ice skate scrape & crystalline frost crunch
        this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
          startTime: now,
          duration: 0.062,
          gain: 0.44,
          filterType: 'bandpass',
          frequency: 3600 * pitch,
          endFrequency: 5200 * pitch,
          q: 2.2,
          attack: 0.004,
        });
        this.spawnTone(ctx, voiceIn, {
          type: 'sine',
          startTime: now + 0.006,
          duration: 0.036,
          startFreq: 2680 * pitch,
          endFreq: 2240 * pitch,
          gain: 0.16,
          attack: 0.002,
        });
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 4. Grumpy White Goose `嘎！` (Dual Formant + LL-012 Strict Anti-Stacking)
  // ---------------------------------------------------------------------------

  private playGooseHonk(
    ctx: AudioContext,
    kind: 'alert' | 'hit' | 'crit' | 'dodge',
    x: number,
    z: number,
    isPlayer: boolean,
    occluded: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const now = ctx.currentTime;

    // Prune finished honk voices
    this.activeHonks = this.activeHonks.filter((v) => v.endTime > now + 0.005);

    // Enforce LL-012 throttle: max 2 concurrent, >= 380ms min interval,
    // while allowing player honks to preempt AI honks with 25ms smooth fade-out.
    if (!isPlayer) {
      if (now - this.lastHonkTime < MIN_HONK_INTERVAL_SEC) return;
      if (this.activeHonks.length >= MAX_CONCURRENT_HONKS) return;
    } else {
      if (now - this.lastPlayerHonkTime < MIN_HONK_INTERVAL_SEC) return;

      // Preempt oldest AI voice if capacity full OR an AI honk fired within the throttle window
      const aiIndex = this.activeHonks.findIndex((v) => !v.isPlayer);
      if (
        (this.activeHonks.length >= MAX_CONCURRENT_HONKS ||
          now - this.lastHonkTime < MIN_HONK_INTERVAL_SEC) &&
        aiIndex !== -1
      ) {
        const victim = this.activeHonks[aiIndex];
        this.preemptHonkVoice(victim, now);
        this.activeHonks.splice(aiIndex, 1);
      } else if (this.activeHonks.length >= MAX_CONCURRENT_HONKS) {
        return;
      }
    }

    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 28, isPlayer);
    if (!spatial) return;

    const isMuffled = occluded && !isPlayer;
    const baseGain = isPlayer ? 0.56 : spatial.gain * (isMuffled ? 0.42 : 0.44);
    const voiceIn = this.createSpatialOut(
      ctx,
      baseGain,
      spatial.pan,
      isMuffled ? 620 : null,
      0.85,
    );

    const envGain = ctx.createGain();
    envGain.gain.setValueAtTime(1.0, now);
    envGain.connect(voiceIn);

    const pitchJitter = randRange(0.96, 1.04);
    const stopCallbacks: Array<(when: number) => void> = [];
    let totalDuration = 0.2;

    if (kind === 'crit') {
      // Smug short double-honk "嘎-嘎！"
      const s1 = this.triggerFormantHonkSyllable(ctx, envGain, {
        startTime: now,
        duration: 0.088,
        fStart: 300 * pitchJitter,
        fPeak: 365 * pitchJitter,
        fEnd: 315 * pitchJitter,
        formantScale: 1.04,
        gain: 0.9,
      });
      const s2 = this.triggerFormantHonkSyllable(ctx, envGain, {
        startTime: now + 0.105,
        duration: 0.115,
        fStart: 340 * pitchJitter,
        fPeak: 435 * pitchJitter,
        fEnd: 350 * pitchJitter,
        formantScale: 1.08,
        gain: 1.0,
      });
      stopCallbacks.push(s1, s2);
      totalDuration = 0.23;
    } else if (kind === 'alert') {
      // Low menacing honk/growl
      stopCallbacks.push(
        this.triggerFormantHonkSyllable(ctx, envGain, {
          startTime: now,
          duration: 0.21,
          fStart: 245 * pitchJitter,
          fPeak: 278 * pitchJitter,
          fEnd: 210 * pitchJitter,
          formantScale: 0.94,
          gain: 0.95,
        }),
      );
      totalDuration = 0.22;
    } else if (kind === 'hit') {
      // Sharp startled upward squawk
      stopCallbacks.push(
        this.triggerFormantHonkSyllable(ctx, envGain, {
          startTime: now,
          duration: 0.175,
          fStart: 315 * pitchJitter,
          fPeak: 480 * pitchJitter,
          fEnd: 385 * pitchJitter,
          formantScale: 1.12,
          gain: 1.0,
        }),
      );
      totalDuration = 0.185;
    } else {
      // 'dodge': brief flutter-honk
      stopCallbacks.push(
        this.triggerFormantHonkSyllable(ctx, envGain, {
          startTime: now,
          duration: 0.115,
          fStart: 285 * pitchJitter,
          fPeak: 355 * pitchJitter,
          fEnd: 260 * pitchJitter,
          formantScale: 1.02,
          gain: 0.82,
        }),
      );
      totalDuration = 0.125;
    }

    this.lastHonkTime = now;
    if (isPlayer) {
      this.lastPlayerHonkTime = now;
    }

    this.activeHonks.push({
      isPlayer,
      startTime: now,
      endTime: now + totalDuration,
      envGain,
      stopAt: (when: number) => {
        for (let i = 0; i < stopCallbacks.length; i += 1) {
          stopCallbacks[i](when);
        }
      },
    });
  }

  private preemptHonkVoice(voice: ActiveHonkVoice, now: number): void {
    try {
      voice.envGain.gain.cancelScheduledValues(now);
      voice.envGain.gain.setValueAtTime(Math.max(0.0001, voice.envGain.gain.value), now);
      voice.envGain.gain.linearRampToValueAtTime(0.0001, now + HONK_PREEMPT_FADE_SEC);
      voice.stopAt(now + HONK_PREEMPT_FADE_SEC + 0.005);
    } catch {
      // Ignore already-completed voices.
    }
  }

  private triggerFormantHonkSyllable(
    ctx: AudioContext,
    dest: AudioNode,
    opts: {
      startTime: number;
      duration: number;
      fStart: number;
      fPeak: number;
      fEnd: number;
      formantScale: number;
      gain: number;
    },
  ): (when: number) => void {
    const t0 = opts.startTime;
    const tMid = t0 + opts.duration * 0.38;
    const tEnd = t0 + opts.duration;

    // Brassy sawtooth vocal cords
    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(opts.fStart, t0);
    saw.frequency.exponentialRampToValueAtTime(opts.fPeak, tMid);
    saw.frequency.exponentialRampToValueAtTime(opts.fEnd, tEnd);

    // Slight nasal chorus sawtooth detuned +0.9% for authentic honk rasp
    const saw2 = ctx.createOscillator();
    saw2.type = 'sawtooth';
    saw2.frequency.setValueAtTime(opts.fStart * 1.009, t0);
    saw2.frequency.exponentialRampToValueAtTime(opts.fPeak * 1.009, tMid);
    saw2.frequency.exponentialRampToValueAtTime(opts.fEnd * 1.009, tEnd);

    const oscMix = ctx.createGain();
    oscMix.gain.setValueAtTime(0.55, t0);
    saw.connect(oscMix);
    saw2.connect(oscMix);

    // Dual-formant vocal tract:
    // Series bandpass backbone (920Hz -> 2050Hz) with moderate Q preserves vocal focus,
    // reinforced by crisp parallel formant peaks so both 920Hz and 2050Hz formants sing cleanly.
    const f1Series = ctx.createBiquadFilter();
    f1Series.type = 'bandpass';
    f1Series.frequency.setValueAtTime(920 * opts.formantScale, t0);
    f1Series.Q.setValueAtTime(1.15, t0);

    const f2Series = ctx.createBiquadFilter();
    f2Series.type = 'bandpass';
    f2Series.frequency.setValueAtTime(2050 * opts.formantScale, t0);
    f2Series.Q.setValueAtTime(1.05, t0);

    const f1Peak = ctx.createBiquadFilter();
    f1Peak.type = 'bandpass';
    f1Peak.frequency.setValueAtTime(920 * opts.formantScale, t0);
    f1Peak.Q.setValueAtTime(3.2, t0);

    const f2Peak = ctx.createBiquadFilter();
    f2Peak.type = 'bandpass';
    f2Peak.frequency.setValueAtTime(2050 * opts.formantScale, t0);
    f2Peak.Q.setValueAtTime(3.6, t0);

    const f1Gain = ctx.createGain();
    f1Gain.gain.setValueAtTime(0.85, t0);
    const f2Gain = ctx.createGain();
    f2Gain.gain.setValueAtTime(0.58, t0);
    const seriesGain = ctx.createGain();
    seriesGain.gain.setValueAtTime(0.65, t0);

    const syllableEnv = ctx.createGain();
    syllableEnv.gain.setValueAtTime(0.0001, t0);
    syllableEnv.gain.linearRampToValueAtTime(opts.gain, t0 + 0.012);
    syllableEnv.gain.setValueAtTime(opts.gain * 0.9, tEnd - Math.min(0.035, opts.duration * 0.35));
    syllableEnv.gain.exponentialRampToValueAtTime(0.0001, tEnd);

    oscMix.connect(f1Series);
    f1Series.connect(f2Series);
    f2Series.connect(seriesGain);
    seriesGain.connect(syllableEnv);

    oscMix.connect(f1Peak);
    f1Peak.connect(f1Gain);
    f1Gain.connect(syllableEnv);

    oscMix.connect(f2Peak);
    f2Peak.connect(f2Gain);
    f2Gain.connect(syllableEnv);

    syllableEnv.connect(dest);

    saw.start(t0);
    saw2.start(t0);
    saw.stop(tEnd + 0.02);
    saw2.stop(tEnd + 0.02);

    return (when: number) => {
      try {
        saw.stop(Math.max(t0 + 0.001, when));
        saw2.stop(Math.max(t0 + 0.001, when));
      } catch {
        // Ignore already-stopped oscillator.
      }
    };
  }

  /**
   * Short low-pitched canine yelp/grunt for stray_dog faction (F5: zero goose honk on dog hits!).
   * Uses low warm nasal resonance + brief breathy bark, routed through 540Hz lowpass when occluded.
   */
  private playDogYelp(
    ctx: AudioContext,
    x: number,
    z: number,
    occluded: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 26, false);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitch = randRange(0.93, 1.07);
    const voiceIn = this.createSpatialOut(
      ctx,
      spatial.gain * (occluded ? 0.48 : 0.54),
      spatial.pan,
      occluded ? 540 : null,
      0.85,
    );

    const throatLpf = ctx.createBiquadFilter();
    throatLpf.type = 'lowpass';
    throatLpf.frequency.setValueAtTime(760 * pitch, now);
    throatLpf.Q.setValueAtTime(1.6, now);
    throatLpf.connect(voiceIn);

    // Quick canine throat pitch contour: 190Hz -> 335Hz -> 135Hz (135ms)
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190 * pitch, now);
    osc.frequency.exponentialRampToValueAtTime(335 * pitch, now + 0.042);
    osc.frequency.exponentialRampToValueAtTime(135 * pitch, now + 0.135);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.75, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(env);
    env.connect(throatLpf);
    osc.start(now);
    osc.stop(now + 0.15);

    // Subtle breathy snort transient
    this.spawnNoiseBurst(ctx, throatLpf, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.065,
      gain: 0.34,
      filterType: 'bandpass',
      frequency: 520 * pitch,
      endFrequency: 280 * pitch,
      q: 1.3,
      attack: 0.004,
    });
  }

  // ---------------------------------------------------------------------------
  // 5. Two-Beat Looting, Doors, Movement, Reload & 3s Extraction Heartbeat
  // ---------------------------------------------------------------------------

  private playDoorToggle(
    ctx: AudioContext,
    open: boolean,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 24, false);
    if (!spatial) return;

    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, clamp(spatial.gain * 0.68, 0.05, 0.8), spatial.pan, null);

    if (open) {
      // Metallic latch click + light iron hinge swing
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now,
        duration: 0.024,
        startFreq: 2100,
        endFreq: 1450,
        gain: 0.35,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sawtooth',
        startTime: now + 0.025,
        duration: 0.12,
        startFreq: 310,
        endFreq: 460,
        gain: 0.09,
        attack: 0.015,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
        startTime: now + 0.02,
        duration: 0.11,
        gain: 0.25,
        filterType: 'bandpass',
        frequency: 620,
        endFrequency: 980,
        q: 1.8,
        attack: 0.01,
      });
    } else {
      // Heavy iron door slam + lock bolt clack
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now,
        duration: 0.095,
        startFreq: 145,
        endFreq: 52,
        gain: 0.72,
        attack: 0.002,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now,
        duration: 0.06,
        gain: 0.45,
        filterType: 'bandpass',
        frequency: 1200,
        endFrequency: 540,
        q: 1.5,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + 0.032,
        duration: 0.03,
        startFreq: 1650,
        endFreq: 1200,
        gain: 0.24,
        attack: 0.001,
      });
    }
  }

  private playContainerOpened(
    ctx: AudioContext,
    kind: ContainerKind,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 22, false);
    const gain = spatial ? clamp(spatial.gain * 0.72, 0.2, 0.78) : 0.45;
    const pan = spatial ? spatial.pan * 0.5 : 0;
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, gain, pan, null);

    if (kind === 'wood_crate') {
      // Wooden lid creak + hollow board pop
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now,
        duration: 0.055,
        startFreq: 290,
        endFreq: 170,
        gain: 0.45,
        attack: 0.002,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
        startTime: now + 0.015,
        duration: 0.135,
        gain: 0.38,
        filterType: 'bandpass',
        frequency: 420,
        endFrequency: 780,
        q: 2.8,
        attack: 0.018,
      });
    } else if (kind === 'safe') {
      // Twin metallic tumbler clicks + heavy safe bolt clunk
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now,
        duration: 0.022,
        startFreq: 2600,
        endFreq: 2100,
        gain: 0.34,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.055,
        duration: 0.025,
        startFreq: 3100,
        endFreq: 2550,
        gain: 0.36,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.095,
        duration: 0.09,
        startFreq: 170,
        endFreq: 75,
        gain: 0.65,
        attack: 0.002,
      });
    } else {
      // toolbox / military_box: crisp twin metal clasp snap + lid pop
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now,
        duration: 0.025,
        startFreq: 2450,
        endFreq: 1850,
        gain: 0.36,
        attack: 0.001,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + 0.048,
        duration: 0.042,
        startFreq: 1220,
        endFreq: 820,
        gain: 0.38,
        attack: 0.001,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now + 0.045,
        duration: 0.045,
        gain: 0.25,
        filterType: 'bandpass',
        frequency: 2900,
        q: 2.2,
        attack: 0.002,
      });
    }
  }

  private playLootRevealed(ctx: AudioContext, rarity: ItemRarity): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.64, 0, null);

    if (rarity === 'normal') {
      // Short crisp tick-pop
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now,
        duration: 0.045,
        startFreq: 1120,
        endFreq: 1460,
        gain: 0.32,
        attack: 0.002,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now,
        duration: 0.012,
        gain: 0.14,
        filterType: 'bandpass',
        frequency: 3600,
        q: 2.0,
        attack: 0.001,
      });
      return;
    }

    // Gold rarity: 0ms latency lock-step with gold frame reveal (F5 <= 20ms!) -> warm crystalline C5-E5-G5-B5 arpeggio
    const notes = [523.25, 659.25, 783.99, 987.77]; // C5, E5, G5, B5
    const stepSec = 0.062;

    for (let i = 0; i < notes.length; i += 1) {
      const freq = notes[i];
      const t = now + i * stepSec;
      const dur = i === notes.length - 1 ? 0.56 : 0.36;

      // Pure warm glockenspiel fundamental
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: t,
        duration: dur,
        startFreq: freq,
        gain: 0.34,
        attack: 0.002,
      });
      // Soft octave warmth
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: t,
        duration: dur * 0.65,
        startFreq: freq * 2.0,
        gain: 0.1,
        attack: 0.002,
      });
      // Crisp metallic glockenspiel bar overtone (~2.76x partial, fast decay)
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: t,
        duration: 0.095,
        startFreq: freq * 2.756,
        gain: 0.14,
        attack: 0.001,
      });
    }
  }

  private playLootTaken(
    ctx: AudioContext,
    rarity: ItemRarity,
    isCurrency: boolean,
  ): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.62, 0, null);

    // Crisp pouch zip + bag snap
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.055,
      gain: 0.28,
      filterType: 'bandpass',
      frequency: 1100,
      endFrequency: 2400,
      q: 2.2,
      attack: 0.004,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.025,
      duration: 0.042,
      startFreq: 680,
      endFreq: 960,
      gain: 0.32,
      attack: 0.002,
    });

    if (isCurrency) {
      // Crisp paper cash rustle-snap
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now + 0.01,
        duration: 0.032,
        gain: 0.34,
        filterType: 'bandpass',
        frequency: 3400,
        q: 1.4,
        attack: 0.002,
      });
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now + 0.044,
        duration: 0.035,
        gain: 0.28,
        filterType: 'bandpass',
        frequency: 3900,
        q: 1.6,
        attack: 0.002,
      });
    }

    if (rarity === 'gold') {
      // Subtle celebratory high C6 shimmer confirmation
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.03,
        duration: 0.24,
        startFreq: 1046.5,
        gain: 0.24,
        attack: 0.002,
      });
    }
  }

  private playPlayerRoll(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.52, 0, null);

    // Quick feather/cloth air-whoosh
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.16,
      gain: 0.56,
      filterType: 'bandpass',
      frequency: 420,
      endFrequency: 980,
      q: 1.0,
      attack: 0.028,
    });
    // Soft roll landing thud
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.15,
      duration: 0.075,
      startFreq: 130,
      endFreq: 56,
      gain: 0.34,
      attack: 0.005,
    });
  }

  private playPlayerHeal(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.55, 0, null);

    // Quick bandage wrap rustle + warm relief two-note interval
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.11,
      gain: 0.3,
      filterType: 'bandpass',
      frequency: 2100,
      endFrequency: 1400,
      q: 1.3,
      attack: 0.012,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.03,
      duration: 0.14,
      startFreq: 440,
      gain: 0.28,
      attack: 0.008,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.11,
      duration: 0.22,
      startFreq: 554.37,
      gain: 0.32,
      attack: 0.008,
    });
  }

  private playReloadStart(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.5, 0, null);

    // Magazine catch release + mag slide-out clack
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.02,
      startFreq: 1900,
      endFreq: 1250,
      gain: 0.32,
      attack: 0.001,
    });
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now + 0.055,
      duration: 0.042,
      gain: 0.32,
      filterType: 'bandpass',
      frequency: 1450,
      endFrequency: 920,
      q: 2.0,
      attack: 0.002,
    });
  }

  private playReloadDone(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.56, 0, null);

    // Crisp mag-in lock thump
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.045,
      startFreq: 310,
      endFreq: 145,
      gain: 0.44,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.005,
      duration: 0.022,
      startFreq: 1650,
      endFreq: 1320,
      gain: 0.28,
      attack: 0.001,
    });

    // Tactical bolt rack clack-clack
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now + 0.072,
      duration: 0.025,
      gain: 0.38,
      filterType: 'bandpass',
      frequency: 2450,
      q: 2.4,
      attack: 0.001,
    });
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now + 0.122,
      duration: 0.028,
      gain: 0.44,
      filterType: 'bandpass',
      frequency: 2950,
      q: 2.2,
      attack: 0.001,
    });
  }

  private playExtractTick(ctx: AudioContext, secondsLeft: number): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.72, 0, null);

    // Dual-beat 58Hz heartbeat (lub-dub)
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.13,
      startFreq: 58,
      endFreq: 42,
      gain: 0.78,
      attack: 0.014,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.175,
      duration: 0.115,
      startFreq: 66,
      endFreq: 46,
      gain: 0.6,
      attack: 0.012,
    });

    // Ascending radio short beep: 3s -> 660Hz, 2s -> 880Hz, 1s -> 1100Hz
    const secBucket = Math.ceil(secondsLeft);
    const beepFreq =
      secBucket >= 3 ? 660 : secBucket === 2 ? 880 : secBucket === 1 ? 1100 : 1320;

    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.01,
      duration: 0.082,
      startFreq: beepFreq,
      gain: 0.34,
      attack: 0.004,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.01,
      duration: 0.072,
      startFreq: beepFreq,
      gain: 0.1,
      attack: 0.004,
    });
  }

  /** Workbench hammer-stamp & mechanical oiling sound on upgrade purchase (F6) */
  private playUpgradeStamp(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.68, 0, null);

    // Heavy bench hammer thump + anvil ring
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.11,
      startFreq: 165,
      endFreq: 52,
      gain: 0.72,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.16,
      startFreq: 1180,
      endFreq: 1140,
      gain: 0.34,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.002,
      duration: 0.12,
      startFreq: 2040,
      endFreq: 1990,
      gain: 0.24,
      attack: 0.001,
    });

    // Crisp mechanical ratchet + oil slide confirmation (115ms later)
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now + 0.115,
      duration: 0.045,
      gain: 0.36,
      filterType: 'bandpass',
      frequency: 2600,
      endFrequency: 3400,
      q: 2.0,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.145,
      duration: 0.18,
      startFreq: 784,
      gain: 0.26,
      attack: 0.004,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.21,
      duration: 0.26,
      startFreq: 1046.5,
      gain: 0.3,
      attack: 0.004,
    });
  }

  /** Crisp banknote-counting riff + cash register chime when selling stash items (F6) */
  private playCashSell(ctx: AudioContext, amount: number): void {
    const now = ctx.currentTime;
    const boost = amount >= 100 ? 1.08 : 1.0;
    const voiceIn = this.createSpatialOut(ctx, clamp(0.62 * boost, 0.4, 0.78), 0, null);

    // 3 quick crisp paper banknote flicks
    const flickOffsets = [0, 0.038, 0.074];
    const flickFreqs = [3200, 3850, 4450];
    for (let i = 0; i < flickOffsets.length; i += 1) {
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now + flickOffsets[i]!,
        duration: 0.026,
        gain: 0.36,
        filterType: 'bandpass',
        frequency: flickFreqs[i]!,
        q: 1.6,
        attack: 0.002,
      });
    }

    // Bright two-note confirmation ping (G6 -> C7)
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.095,
      duration: 0.14,
      startFreq: 1567.98,
      gain: 0.24,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.14,
      duration: 0.22,
      startFreq: 2093.0,
      gain: 0.28,
      attack: 0.002,
    });
  }

  private playRunEnded(ctx: AudioContext, extracted: boolean): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.76, 0, null);

    if (extracted) {
      // Heavy extraction vehicle horn + warm triumphant lock-in chord
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.setValueAtTime(860, now);
      hornFilter.Q.setValueAtTime(1.1, now);
      hornFilter.connect(voiceIn);

      this.spawnTone(ctx, hornFilter, {
        type: 'sawtooth',
        startTime: now,
        duration: 0.56,
        startFreq: 146.83, // D3
        endFreq: 145.5,
        gain: 0.34,
        attack: 0.025,
      });
      this.spawnTone(ctx, hornFilter, {
        type: 'sawtooth',
        startTime: now,
        duration: 0.56,
        startFreq: 220.0, // A3
        endFreq: 218.8,
        gain: 0.24,
        attack: 0.025,
      });

      // Mechanical latch lock-in click
      this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
        startTime: now + 0.12,
        duration: 0.032,
        gain: 0.34,
        filterType: 'bandpass',
        frequency: 2200,
        q: 2.0,
        attack: 0.002,
      });

      // Warm lock-in major chord (C4 - G4 - C5 - E5)
      const chord = [261.63, 392.0, 523.25, 659.25];
      for (let i = 0; i < chord.length; i += 1) {
        this.spawnTone(ctx, voiceIn, {
          type: 'triangle',
          startTime: now + 0.12 + i * 0.035,
          duration: 0.62,
          startFreq: chord[i],
          gain: 0.2,
          attack: 0.012,
        });
      }
    } else {
      // Defeated: muffled radio cutoff + descending power-down
      this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
        startTime: now,
        duration: 0.18,
        gain: 0.34,
        filterType: 'lowpass',
        frequency: 640,
        endFrequency: 180,
        q: 0.9,
        attack: 0.008,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now,
        duration: 0.52,
        startFreq: 215,
        endFreq: 78,
        gain: 0.42,
        attack: 0.01,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now + 0.05,
        duration: 0.48,
        startFreq: 110,
        endFreq: 48,
        gain: 0.46,
        attack: 0.015,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Iter 4 Procedural SFX: Explosions, Grenades, Bosses, Vault Locks & Armor
  // ---------------------------------------------------------------------------

  /** Heavy sub-bass detonation rumble + roaring shockwave + metallic shrapnel tail */
  private playExplosion(
    ctx: AudioContext,
    x: number,
    z: number,
    radius: number,
    isBarrel: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const maxDist = Math.max(46, radius * 11);
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 13, maxDist, false);
    if (!spatial) return;

    const now = ctx.currentTime;
    const pitch = randRange(0.95, 1.05);
    const gainLevel = clamp(spatial.gain * (isBarrel ? 1.1 : 1.0), 0.14, 1.0);
    const voiceIn = this.createSpatialOut(ctx, gainLevel, spatial.pan, null);

    // Layer 1: Deep sub-bass detonation shockwave (116Hz -> 24Hz)
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: isBarrel ? 0.46 : 0.38,
      startFreq: (isBarrel ? 112 : 124) * pitch,
      endFreq: 24 * pitch,
      gain: 0.96,
      attack: 0.003,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now,
      duration: 0.26,
      startFreq: 185 * pitch,
      endFreq: 38 * pitch,
      gain: 0.54,
      attack: 0.002,
    });

    // Layer 2: Wide broadband concussive blast & rolling fiery tail
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.14,
      gain: 0.88,
      filterType: 'lowpass',
      frequency: 2400 * pitch,
      endFrequency: 420 * pitch,
      q: 0.7,
      attack: 0.002,
    });
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.02,
      duration: isBarrel ? 0.62 : 0.52,
      gain: 0.78,
      filterType: 'lowpass',
      frequency: 760 * pitch,
      endFrequency: 140 * pitch,
      q: 0.85,
      attack: 0.015,
    });

    // Layer 3: Delayed metallic shrapnel pings & debris clatter tail (+75ms..+230ms)
    const shrapnelTimes = [0.075, 0.14, 0.215];
    const shrapnelFreqs = [1920, 2650, 1480];
    for (let i = 0; i < shrapnelTimes.length; i += 1) {
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + shrapnelTimes[i]!,
        duration: 0.09,
        startFreq: shrapnelFreqs[i]! * pitch,
        endFreq: shrapnelFreqs[i]! * 0.92 * pitch,
        gain: 0.24 - i * 0.04,
        attack: 0.002,
      });
    }
  }

  /** Crisp pull-pin metallic ring + parabolic air whoosh on grenade throw */
  private playGrenadeThrown(
    ctx: AudioContext,
    x: number,
    z: number,
    isPlayer: boolean,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 9, 28, isPlayer);
    if (!spatial) return;

    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, isPlayer ? 0.66 : spatial.gain * 0.55, spatial.pan, null);

    // Metallic pin-pull snap & brass spoon ting
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.045,
      startFreq: 2650,
      endFreq: 2520,
      gain: 0.34,
      attack: 0.001,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'triangle',
      startTime: now + 0.018,
      duration: 0.055,
      startFreq: 3820,
      endFreq: 3560,
      gain: 0.22,
      attack: 0.001,
    });
    // Parabolic throw air whoosh
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now + 0.032,
      duration: 0.19,
      gain: 0.44,
      filterType: 'bandpass',
      frequency: 520,
      endFrequency: 1320,
      q: 1.3,
      attack: 0.035,
    });
  }

  /** Named Boss attack telegraph: urgent sniper lock-on beeps vs deep menacing charge horn */
  private playBossTelegraph(
    ctx: AudioContext,
    telegraphType: BossTelegraphType,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 12, 42, false);
    if (!spatial) return;

    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, clamp(spatial.gain * 0.86, 0.28, 0.88), spatial.pan, null);

    if (telegraphType === 'sniper') {
      // Escalating triple sniper laser lock-on beep ("di-di-DI!")
      const freqs = [1320, 1660, 2093];
      for (let i = 0; i < freqs.length; i += 1) {
        const t = now + i * 0.12;
        this.spawnTone(ctx, voiceIn, {
          type: 'sine',
          startTime: t,
          duration: 0.085,
          startFreq: freqs[i]!,
          gain: 0.36 + i * 0.06,
          attack: 0.003,
        });
        this.spawnTone(ctx, voiceIn, {
          type: 'triangle',
          startTime: t,
          duration: 0.075,
          startFreq: freqs[i]! * 1.5,
          gain: 0.12,
          attack: 0.002,
        });
      }
    } else if (telegraphType === 'charge') {
      // Deep menacing war-horn growl sweep + heavy stomp
      const hornFilter = ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.setValueAtTime(640, now);
      hornFilter.Q.setValueAtTime(1.4, now);
      hornFilter.connect(voiceIn);

      this.spawnTone(ctx, hornFilter, {
        type: 'sawtooth',
        startTime: now,
        duration: 0.36,
        startFreq: 168,
        endFreq: 96,
        gain: 0.48,
        attack: 0.02,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: now,
        duration: 0.18,
        startFreq: 95,
        endFreq: 42,
        gain: 0.62,
        attack: 0.005,
      });
    } else {
      // Boss grenade warning double tactical whistle pulse
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now,
        duration: 0.09,
        startFreq: 880,
        endFreq: 1180,
        gain: 0.36,
        attack: 0.004,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + 0.11,
        duration: 0.11,
        startFreq: 980,
        endFreq: 1320,
        gain: 0.42,
        attack: 0.004,
      });
    }
  }

  /** Heavy boss-down impact + triumphant war-chest loot chord */
  private playBossDefeated(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.82, 0, null);

    // Weighty knockout thump
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.24,
      startFreq: 135,
      endFreq: 34,
      gain: 0.82,
      attack: 0.003,
    });
    // Triumphant brassy D-major loot chord (D4 - F#4 - A4 - D5)
    const notes = [293.66, 369.99, 440.0, 587.33];
    for (let i = 0; i < notes.length; i += 1) {
      const t = now + 0.06 + i * 0.055;
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: t,
        duration: 0.62,
        startFreq: notes[i]!,
        gain: 0.28,
        attack: 0.01,
      });
      this.spawnTone(ctx, voiceIn, {
        type: 'sine',
        startTime: t,
        duration: 0.48,
        startFreq: notes[i]! * 2,
        gain: 0.11,
        attack: 0.006,
      });
    }
  }

  /** Crisp electronic keycard swipe chirp + solid heavy vault deadbolt retract */
  private playDoorUnlocked(
    ctx: AudioContext,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 24, false);
    const gain = spatial ? clamp(spatial.gain * 0.78, 0.35, 0.82) : 0.55;
    const pan = spatial ? spatial.pan * 0.5 : 0;
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, gain, pan, null);

    // Two-tone positive keycard access beep (E6 -> B6)
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.065,
      startFreq: 1318.5,
      gain: 0.32,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.072,
      duration: 0.11,
      startFreq: 1975.5,
      gain: 0.36,
      attack: 0.002,
    });
    // Heavy metallic vault deadbolt slide & clunk (+135ms)
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now + 0.135,
      duration: 0.055,
      gain: 0.42,
      filterType: 'bandpass',
      frequency: 2150,
      endFrequency: 1320,
      q: 2.0,
      attack: 0.002,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.145,
      duration: 0.095,
      startFreq: 210,
      endFreq: 72,
      gain: 0.62,
      attack: 0.002,
    });
  }

  /** Muffled locked-door handle rattle + low two-tone denial buzz */
  private playDoorLockedDeny(
    ctx: AudioContext,
    x: number,
    z: number,
    listenerX: number,
    listenerZ: number,
  ): void {
    const spatial = this.computeSpatial(x, z, listenerX, listenerZ, 8, 22, false);
    const gain = spatial ? clamp(spatial.gain * 0.72, 0.35, 0.78) : 0.52;
    const pan = spatial ? spatial.pan * 0.5 : 0;
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, gain, pan, null);

    // Dull iron handle rattle
    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.045,
      gain: 0.45,
      filterType: 'bandpass',
      frequency: 720,
      q: 1.6,
      attack: 0.002,
    });
    // Low two-tone access-denied buzz (280Hz -> 185Hz)
    this.spawnTone(ctx, voiceIn, {
      type: 'square',
      startTime: now + 0.02,
      duration: 0.07,
      startFreq: 280,
      gain: 0.18,
      attack: 0.003,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'square',
      startTime: now + 0.105,
      duration: 0.11,
      startFreq: 185,
      gain: 0.22,
      attack: 0.003,
    });
  }

  /** Crisp ceramic/kevlar ballistic plate shatter when player armor breaks */
  private playArmorBroken(ctx: AudioContext): void {
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.84, 0, null);

    // Sharp ceramic plate crack
    this.spawnNoiseBurst(ctx, voiceIn, this.whiteNoiseBuffer, {
      startTime: now,
      duration: 0.075,
      gain: 0.72,
      filterType: 'highpass',
      frequency: 2200,
      q: 1.1,
      attack: 0.001,
    });
    // Cascading metallic/ceramic shard pings
    const shardFreqs = [2180, 1640, 1180];
    for (let i = 0; i < shardFreqs.length; i += 1) {
      this.spawnTone(ctx, voiceIn, {
        type: 'triangle',
        startTime: now + i * 0.032,
        duration: 0.11,
        startFreq: shardFreqs[i]!,
        endFreq: shardFreqs[i]! * 0.78,
        gain: 0.34 - i * 0.06,
        attack: 0.001,
      });
    }
    // Dull chest impact beneath breaking vest
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now,
      duration: 0.12,
      startFreq: 145,
      endFreq: 46,
      gain: 0.56,
      attack: 0.002,
    });
  }

  /** Subtle distant low storm thunder roll as 2.5m storm night deepens */
  private playStormRumble(ctx: AudioContext, intensity: number): void {
    const level = clamp(intensity, 0.15, 1.0);
    const now = ctx.currentTime;
    const voiceIn = this.createSpatialOut(ctx, 0.32 * level, 0, null);

    this.spawnNoiseBurst(ctx, voiceIn, this.pinkNoiseBuffer, {
      startTime: now,
      duration: 0.75,
      gain: 0.62,
      filterType: 'lowpass',
      frequency: 190,
      endFrequency: 72,
      q: 0.8,
      attack: 0.12,
    });
    this.spawnTone(ctx, voiceIn, {
      type: 'sine',
      startTime: now + 0.04,
      duration: 0.52,
      startFreq: 68,
      endFreq: 34,
      gain: 0.42,
      attack: 0.08,
    });
  }
}
