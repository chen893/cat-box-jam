import {
  getLoungeCatSpec,
  type CatBreedId,
  type ContainerSkinId,
  type LoungeCatId,
} from '@cat-box-jam/core';
import type { LoungeChonkLevel, PetStrokeZone } from '@cat-box-jam/render';
import { AUDIO_MEDIA_URLS } from '../assets/media-manifest.ts';

type SfxKey =
  | 'meow1'
  | 'meow2'
  | 'petMeowBliss'
  | 'petFurBrush'
  | 'petPurrLoop'
  | 'petTrill'
  | 'petNuzzle'
  | 'catHop'
  | 'catBumpGrump'
  | 'sealTape'
  | 'sealBag'
  | 'sealAirfryer'
  | 'sealKeyboard'
  | 'receiptPrinter'
  | 'victoryChime';

const SFX_URLS: Record<SfxKey, string> = {
  meow1: AUDIO_MEDIA_URLS.meows[0]!,
  meow2: AUDIO_MEDIA_URLS.meows[1]!,
  petMeowBliss: AUDIO_MEDIA_URLS.sfx.petMeowBliss,
  petFurBrush: AUDIO_MEDIA_URLS.sfx.petFurBrush,
  petPurrLoop: AUDIO_MEDIA_URLS.sfx.petPurrLoop,
  petTrill: AUDIO_MEDIA_URLS.sfx.petTrill,
  petNuzzle: AUDIO_MEDIA_URLS.sfx.petNuzzle,
  catHop: AUDIO_MEDIA_URLS.sfx.catHop,
  catBumpGrump: AUDIO_MEDIA_URLS.sfx.catBumpGrump,
  sealTape: AUDIO_MEDIA_URLS.sfx.sealTape,
  sealBag: AUDIO_MEDIA_URLS.sfx.sealBag,
  sealAirfryer: AUDIO_MEDIA_URLS.sfx.sealAirfryer,
  sealKeyboard: AUDIO_MEDIA_URLS.sfx.sealKeyboard,
  receiptPrinter: AUDIO_MEDIA_URLS.sfx.receiptPrinter,
  victoryChime: AUDIO_MEDIA_URLS.sfx.victoryChime,
};

const BREED_PITCH: Record<CatBreedId, number> = {
  orange: 0.94,
  void: 0.9,
  cow: 1.0,
  calico: 1.05,
  siamese: 1.1,
};

const BGM_VOLUME_NORMAL = 0.22;
const BGM_VOLUME_PET_ROOM = 0.085;

function resolveCatPitch(catId?: LoungeCatId, chonk: LoungeChonkLevel = 'normal'): number {
  const chonkMul = chonk === 'slim' ? 1.06 : chonk === 'chonk' ? 0.93 : 1.0;
  if (!catId) return chonkMul;
  const spec = getLoungeCatSpec(catId);
  return (BREED_PITCH[spec.breed] ?? 1.0) * chonkMul;
}

/**
 * H5 / 小红书离线包高质感真实 Foley / ASMR 混音引擎：
 * - 治愈猫咖 BGM 走轻量流式 Audio（进撸猫室自动柔和压低音量，突出近距 ASMR 触感）；
 * - 15 条真实 Seed Audio 1.0 采样优先解码入 Web Audio AudioBuffer 实现 <5ms 零延迟多轨混音、
 *   速度/部位滤波顺毛切片与呼吸感真猫呼噜无缝循环；
 * - 若处于受限 file:// WebView 无法 fetch 解码，自动无感回退至 HTMLAudioElement，零报错。
 */
export class MediaAudioPlayer {
  private bgmEl: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private masterGain: GainNode | null = null;

  private readonly buffers = new Map<SfxKey, AudioBuffer>();
  private readonly loadingKeys = new Set<SfxKey>();
  private readonly htmlAudioFallbacks = new Map<SfxKey, HTMLAudioElement[]>();
  private readonly htmlAudioCursors = new Map<SfxKey, number>();
  private fetchBlocked = false;

  // 撸猫室真猫呼噜连续循环声道（仅高愉悦顺毛时温柔淡入，松手平稳归零）
  private purrSource: AudioBufferSourceNode | null = null;
  private purrGain: GainNode | null = null;
  private purrFallbackEl: HTMLAudioElement | null = null;
  private purrStopTimerId: number | null = null;
  private purrIntensity = 0;

  // 猫咪声带单声道互斥控制（彻底消除连点主页/快速连消时的多猫叫叠音吵闹）
  private activeVocalSource: AudioBufferSourceNode | null = null;
  private activeVocalGain: GainNode | null = null;
  private activeHtmlVocalEl: HTMLAudioElement | null = null;
  private readonly lastSfxPlayMs = new Map<SfxKey, number>();
  private lastVocalMs = 0;
  private lastCatHopMs = 0;

  private meowCursor = 0;
  private lastBrushMs = 0;
  private masterMuted = false;
  private bgmMuted = false;
  private petRoomAmbience = false;
  private pageHidden = typeof document !== 'undefined' && Boolean(document.hidden);
  private pageUnloaded = false;
  private bgmPlayPending = false;
  private unlocked = false;
  private bgmInitialized = false;
  private preloadTriggered = false;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.handlePageSuspend(false);
        } else {
          this.handlePageResume();
        }
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        this.handlePageSuspend(true);
      });
      window.addEventListener('beforeunload', () => {
        this.handlePageSuspend(true);
      });
      window.addEventListener('pageshow', () => {
        if (typeof document === 'undefined' || !document.hidden) {
          this.handlePageResume();
        }
      });
    }
  }

  private handlePageSuspend(unloading: boolean): void {
    this.pageHidden = true;
    if (unloading) {
      this.pageUnloaded = true;
    }
    this.pauseBgm();
    this.stopAllTransient(true);
    if (this.audioCtx && this.audioCtx.state === 'running') {
      void this.audioCtx.suspend().catch(() => {});
    }
  }

  private handlePageResume(): void {
    this.pageHidden = false;
    this.pageUnloaded = false;
    if (this.unlocked && !this.masterMuted && this.audioCtx && this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    this.syncBgmPlayback();
  }

  private isAudiblePageActive(): boolean {
    return (
      !this.pageUnloaded &&
      !this.pageHidden &&
      (typeof document === 'undefined' || !document.hidden)
    );
  }

  /** 立刻停止所有一次性音效、猫叫与呼噜（退页、切后台、切出撸猫室调用） */
  stopAllTransient(immediate = true): void {
    if (this.purrStopTimerId !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.purrStopTimerId);
      this.purrStopTimerId = null;
    }
    this.purrIntensity = 0;

    if (this.purrSource || this.purrGain) {
      const srcToStop = this.purrSource;
      const gainToDisconnect = this.purrGain;
      this.purrSource = null;
      this.purrGain = null;
      try {
        if (gainToDisconnect && this.audioCtx) {
          const now = this.audioCtx.currentTime;
          gainToDisconnect.gain.cancelScheduledValues(now);
          gainToDisconnect.gain.setValueAtTime(0.0001, now);
        }
        srcToStop?.stop();
        gainToDisconnect?.disconnect();
      } catch {
        // ignore
      }
    }

    if (this.purrFallbackEl) {
      try {
        this.purrFallbackEl.pause();
        this.purrFallbackEl.currentTime = 0;
      } catch {
        // ignore
      }
    }

    if (this.audioCtx) {
      this.stopActiveVocal(this.audioCtx, immediate);
    }

    if (this.activeHtmlVocalEl) {
      try {
        this.activeHtmlVocalEl.pause();
        this.activeHtmlVocalEl.currentTime = 0;
      } catch {
        // ignore
      }
      this.activeHtmlVocalEl = null;
    }

    if (immediate) {
      this.htmlAudioFallbacks.forEach((pool) => {
        for (const el of pool) {
          try {
            if (!el.paused) {
              el.pause();
            }
            el.currentTime = 0;
          } catch {
            // ignore
          }
        }
      });
    }
  }

  private ensureBgm(): void {
    if (this.bgmInitialized || typeof Audio === 'undefined') return;
    this.bgmInitialized = true;
    try {
      const bgm = new Audio(AUDIO_MEDIA_URLS.bgmCatCafe);
      bgm.loop = true;
      bgm.preload = 'auto';
      bgm.volume = this.petRoomAmbience ? BGM_VOLUME_PET_ROOM : BGM_VOLUME_NORMAL;
      this.bgmEl = bgm;
    } catch {
      this.bgmEl = null;
    }
  }

  private ensureWebAudio(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.audioCtx) {
      try {
        this.audioCtx = new AudioCtx();
      } catch {
        return null;
      }
    }

    if (!this.sfxBus && this.audioCtx) {
      const now = this.audioCtx.currentTime;
      const bus = this.audioCtx.createGain();
      bus.gain.setValueAtTime(1, now);

      const master = this.audioCtx.createGain();
      master.gain.setValueAtTime(this.masterMuted ? 0 : 0.95, now);

      try {
        const comp = this.audioCtx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-12, now);
        comp.knee.setValueAtTime(16, now);
        comp.ratio.setValueAtTime(5, now);
        comp.attack.setValueAtTime(0.004, now);
        comp.release.setValueAtTime(0.12, now);
        bus.connect(comp);
        comp.connect(master);
      } catch {
        bus.connect(master);
      }
      master.connect(this.audioCtx.destination);
      this.sfxBus = bus;
      this.masterGain = master;
    }

    if (this.audioCtx.state !== 'running') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  private preloadAllBuffers(): void {
    if (this.preloadTriggered) return;
    this.preloadTriggered = true;
    const keys = Object.keys(SFX_URLS) as SfxKey[];
    for (const key of keys) {
      this.loadBuffer(key);
    }
  }

  private loadBuffer(key: SfxKey): void {
    if (this.buffers.has(key) || this.loadingKeys.has(key) || this.fetchBlocked) return;
    const ctx = this.ensureWebAudio();
    if (!ctx || typeof fetch !== 'function') {
      this.fetchBlocked = true;
      return;
    }
    this.loadingKeys.add(key);
    void fetch(SFX_URLS[key])
      .then((res) => {
        if (!res.ok) throw new Error('fetch_failed');
        return res.arrayBuffer();
      })
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        this.buffers.set(key, decoded);
        this.loadingKeys.delete(key);
      })
      .catch(() => {
        // file:// 或解码受限时静默切换 HTMLAudioElement 回退
        this.fetchBlocked = true;
        this.loadingKeys.delete(key);
      });
  }

  private playHtmlFallback(
    key: SfxKey,
    volume: number,
    rate = 1,
    monophonicVocal = false
  ): boolean {
    if (this.masterMuted || !this.isAudiblePageActive() || typeof Audio === 'undefined') {
      return false;
    }
    try {
      if (monophonicVocal && this.activeHtmlVocalEl) {
        try {
          this.activeHtmlVocalEl.pause();
          this.activeHtmlVocalEl.currentTime = 0;
        } catch {
          // ignore
        }
        this.activeHtmlVocalEl = null;
      }
      let pool = this.htmlAudioFallbacks.get(key);
      if (!pool) {
        pool = [0, 1].map(() => {
          const el = new Audio(SFX_URLS[key]);
          el.preload = 'auto';
          return el;
        });
        this.htmlAudioFallbacks.set(key, pool);
      }
      const idx = this.htmlAudioCursors.get(key) ?? 0;
      this.htmlAudioCursors.set(key, idx + 1);
      const el = pool[idx % pool.length]!;
      el.pause();
      el.currentTime = 0;
      el.volume = Math.max(0, Math.min(1, volume));
      el.playbackRate = Math.max(0.65, Math.min(1.5, rate));
      if (monophonicVocal) {
        this.activeHtmlVocalEl = el;
      }
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (this.masterMuted || !this.isAudiblePageActive()) {
            try {
              el.pause();
            } catch {
              // ignore
            }
          }
        }).catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private stopActiveVocal(ctx: AudioContext, immediate = false): void {
    const prevSrc = this.activeVocalSource;
    const prevGain = this.activeVocalGain;
    this.activeVocalSource = null;
    this.activeVocalGain = null;
    if (!prevSrc || !prevGain) return;
    try {
      const now = ctx.currentTime;
      prevGain.gain.cancelScheduledValues(now);
      if (immediate) {
        prevGain.gain.setValueAtTime(0.0001, now);
        prevSrc.stop();
      } else {
        prevGain.gain.setTargetAtTime(0.0001, now, 0.012);
        prevSrc.stop(now + 0.045);
      }
    } catch {
      // ignore already-stopped node
    }
  }

  private playSample(
    key: SfxKey,
    opts: {
      volume?: number;
      rate?: number;
      lowpassHz?: number;
      offsetSec?: number;
      durationSec?: number;
      fadeInSec?: number;
      fadeOutSec?: number;
      monophonicVocal?: boolean;
      cooldownMs?: number;
    } = {}
  ): boolean {
    if (this.masterMuted || !this.isAudiblePageActive()) return true;
    if (opts.cooldownMs && opts.cooldownMs > 0) {
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prevMs = this.lastSfxPlayMs.get(key) ?? 0;
      if (nowMs - prevMs < opts.cooldownMs) {
        return true;
      }
      this.lastSfxPlayMs.set(key, nowMs);
    }
    const volume = opts.volume ?? 0.65;
    const rate = opts.rate ?? 1.0;

    const ctx = this.ensureWebAudio();
    const buf = this.buffers.get(key);
    if (ctx && this.sfxBus && buf && ctx.state === 'running') {
      try {
        if (opts.monophonicVocal) {
          this.stopActiveVocal(ctx);
        }
        const now = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.setValueAtTime(Math.max(0.5, Math.min(1.8, rate)), now);

        let head: AudioNode = src;
        if (opts.lowpassHz) {
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(opts.lowpassHz, now);
          head.connect(lp);
          head = lp;
        }

        const gain = ctx.createGain();
        const maxDur = Math.max(0.04, buf.duration - (opts.offsetSec ?? 0));
        const dur = opts.durationSec ? Math.min(opts.durationSec, maxDur) : maxDur;
        const fin = opts.fadeInSec ?? 0.004;
        const fout = opts.fadeOutSec ?? 0;

        if (fin > 0.004 || fout > 0.004) {
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.linearRampToValueAtTime(volume, now + Math.min(fin, dur * 0.45));
          if (fout > 0.004) {
            const fadeStart = now + Math.max(fin, (dur / rate) - fout);
            gain.gain.setValueAtTime(volume, fadeStart);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + dur / rate);
          }
        } else {
          gain.gain.setValueAtTime(volume, now);
        }

        head.connect(gain);
        gain.connect(this.sfxBus);

        if (opts.monophonicVocal) {
          this.activeVocalSource = src;
          this.activeVocalGain = gain;
        }

        src.onended = () => {
          if (this.activeVocalSource === src) {
            this.activeVocalSource = null;
            this.activeVocalGain = null;
          }
          try {
            gain.disconnect();
          } catch {
            // ignore
          }
        };

        if (opts.durationSec !== undefined) {
          src.start(now, opts.offsetSec ?? 0, dur);
        } else {
          src.start(now, opts.offsetSec ?? 0);
        }
        return true;
      } catch {
        // fall through to HTMLAudio fallback
      }
    }

    if (!this.buffers.has(key) && !this.fetchBlocked) {
      this.loadBuffer(key);
    }
    if (this.fetchBlocked) {
      return this.playHtmlFallback(key, volume, rate, opts.monophonicVocal);
    }
    return false;
  }

  unlock(): void {
    if (!this.isAudiblePageActive()) return;
    this.unlocked = true;
    this.ensureBgm();
    this.ensureWebAudio();
    this.preloadAllBuffers();
    this.syncBgmPlayback();
  }

  setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    if (this.audioCtx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : 0.95,
        this.audioCtx.currentTime,
        0.015
      );
    }
    if (muted) {
      this.stopAllTransient(true);
    }
    this.syncBgmPlayback();
  }

  setBgmMuted(muted: boolean): void {
    this.bgmMuted = muted;
    this.syncBgmPlayback();
  }

  /** 进入独立撸猫室时自动压低猫咖 BGM，突出近距顺毛与真猫呼噜 ASMR */
  setPetRoomAmbience(active: boolean): void {
    this.petRoomAmbience = active;
    if (!active) {
      this.stopAllTransient(false);
    }
    if (this.bgmEl) {
      try {
        this.bgmEl.volume = active ? BGM_VOLUME_PET_ROOM : BGM_VOLUME_NORMAL;
      } catch {
        // ignore
      }
    }
  }

  isBgmAudible(): boolean {
    return !this.masterMuted && !this.bgmMuted;
  }

  private pauseBgm(): void {
    this.bgmPlayPending = false;
    if (!this.bgmEl) return;
    try {
      if (!this.bgmEl.paused) {
        this.bgmEl.pause();
      }
    } catch {
      // ignore pause errors
    }
  }

  private syncBgmPlayback(): void {
    if (!this.bgmEl) return;
    const shouldPlay =
      this.unlocked &&
      !this.masterMuted &&
      !this.bgmMuted &&
      this.isAudiblePageActive();

    if (!shouldPlay) {
      this.pauseBgm();
      return;
    }

    try {
      this.bgmEl.volume = this.petRoomAmbience
        ? BGM_VOLUME_PET_ROOM
        : BGM_VOLUME_NORMAL;
      if (this.bgmEl.paused && !this.bgmPlayPending) {
        this.bgmPlayPending = true;
        const p = this.bgmEl.play();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            this.bgmPlayPending = false;
            if (
              this.masterMuted ||
              this.bgmMuted ||
              !this.isAudiblePageActive()
            ) {
              this.pauseBgm();
            }
          }).catch(() => {
            this.bgmPlayPending = false;
          });
        } else {
          this.bgmPlayPending = false;
        }
      }
    } catch {
      this.bgmPlayPending = false;
    }
  }

  // =========================================================================
  // 1. 撸猫室 ASMR 专属动态声景（顺毛颗粒切片 / 呼吸呼噜淡入 / 颤音 / 补蹭 / 3 音色撒娇喵）
  // =========================================================================

  playPetFurBrush(speed01: number, zone: PetStrokeZone = 'back'): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastBrushMs < 95) return true;
    this.lastBrushMs = nowMs;

    const s = Math.max(0.1, Math.min(1, speed01));
    const buf = this.buffers.get('petFurBrush');
    const maxOffset = buf ? Math.max(0.05, buf.duration - 0.34) : 0.8;
    const offsetSec = Math.random() * maxOffset;
    const lowpassHz = zone === 'head' ? 3200 : zone === 'rump' ? 5600 : 4500;
    const rate = 0.9 + s * 0.24 + (Math.random() - 0.5) * 0.05;
    const volume = 0.28 + s * 0.26;

    return this.playSample('petFurBrush', {
      volume,
      rate,
      lowpassHz,
      offsetSec,
      durationSec: 0.28,
      fadeInSec: 0.05,
      fadeOutSec: 0.09,
    });
  }

  /** 按撸猫愉悦度实时呼吸调制真猫呼噜无缝循环（松手或离场平滑归零） */
  setPetPurrIntensity(intensity01: number, catId?: LoungeCatId): void {
    const target =
      this.masterMuted || !this.petRoomAmbience || !this.isAudiblePageActive()
        ? 0
        : Math.max(0, Math.min(1, intensity01));
    this.purrIntensity = target;

    const ctx = this.audioCtx;
    const buf = this.buffers.get('petPurrLoop');

    if (ctx && this.sfxBus && buf && ctx.state === 'running') {
      const now = ctx.currentTime;
      if (target > 0.02) {
        if (this.purrStopTimerId !== null && typeof window !== 'undefined') {
          window.clearTimeout(this.purrStopTimerId);
          this.purrStopTimerId = null;
        }
        if (!this.purrSource || !this.purrGain) {
          try {
            const src = ctx.createBufferSource();
            src.buffer = buf;
            src.loop = true;
            const gain = ctx.createGain();
            gain.gain.setValueAtTime(0.0001, now);
            src.connect(gain);
            gain.connect(this.sfxBus);
            src.start(now, Math.random() * 0.8);
            this.purrSource = src;
            this.purrGain = gain;
          } catch {
            this.purrSource = null;
            this.purrGain = null;
          }
        }
        if (this.purrSource && this.purrGain) {
          const pitch = resolveCatPitch(catId, 'normal');
          this.purrSource.playbackRate.setTargetAtTime(
            Math.max(0.88, Math.min(1.12, pitch)),
            now,
            0.12
          );
          this.purrGain.gain.setTargetAtTime(target * 0.34, now, 0.18);
        }
      } else if (this.purrGain) {
        this.purrGain.gain.setTargetAtTime(0.0001, now, 0.14);
        const srcToStop = this.purrSource;
        const gainToDisconnect = this.purrGain;
        this.purrSource = null;
        this.purrGain = null;
        if (this.purrStopTimerId !== null && typeof window !== 'undefined') {
          window.clearTimeout(this.purrStopTimerId);
        }
        this.purrStopTimerId = window.setTimeout(() => {
          this.purrStopTimerId = null;
          try {
            srcToStop?.stop();
            gainToDisconnect.disconnect();
          } catch {
            // ignore
          }
        }, 420);
      }
      return;
    }

    // file:// WebView 下的 HTMLAudio 降级无缝呼噜
    if (this.fetchBlocked && typeof Audio !== 'undefined') {
      if (target > 0.02) {
        if (!this.purrFallbackEl) {
          this.purrFallbackEl = new Audio(SFX_URLS.petPurrLoop);
          this.purrFallbackEl.loop = true;
        }
        this.purrFallbackEl.volume = Math.min(0.32, target * 0.32);
        if (this.purrFallbackEl.paused) {
          void this.purrFallbackEl.play().catch(() => {});
        }
      } else if (this.purrFallbackEl && !this.purrFallbackEl.paused) {
        this.purrFallbackEl.pause();
      }
    }
  }

  getPurrIntensity(): number {
    return this.purrIntensity;
  }

  playPetTrill(catId?: LoungeCatId): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    // 380ms 单声道防叠音冷却：连点主页探头猫绝不叠出多只猫同时乱叫
    if (nowMs - this.lastVocalMs < 380) return true;
    this.lastVocalMs = nowMs;
    const pitch = resolveCatPitch(catId, 'normal') * (0.98 + Math.random() * 0.04);
    return this.playSample('petTrill', {
      volume: 0.54,
      rate: pitch,
      monophonicVocal: true,
    });
  }

  playPetNuzzle(catId?: LoungeCatId): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVocalMs < 240) return true;
    this.lastVocalMs = nowMs;
    const pitch = resolveCatPitch(catId, 'normal') * (0.97 + Math.random() * 0.06);
    return this.playSample('petNuzzle', {
      volume: 0.48,
      rate: pitch,
      monophonicVocal: true,
    });
  }

  playHappyMeow(chonk: LoungeChonkLevel = 'normal', catId?: LoungeCatId): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVocalMs < 420) return true;
    this.lastVocalMs = nowMs;
    const pool: SfxKey[] = ['petMeowBliss', 'meow1', 'meow2'];
    const key = pool[this.meowCursor % pool.length]!;
    this.meowCursor += 1;
    const pitch = resolveCatPitch(catId, chonk);
    const played = this.playSample(key, {
      volume: 0.64,
      rate: pitch,
      monophonicVocal: true,
    });
    if (played) return true;
    return this.playHtmlFallback(key, 0.64, pitch, true);
  }

  // =========================================================================
  // 2. 全游戏真实 Foley 采样（解谜猫跳 / 撞臀 / 睡猫 / 5 容器封箱 / 面单吐纸 / 通关风铃）
  // =========================================================================

  /**
   * 局内猫咪起跳溜出：
   * - 采用 520ms 声带冷却 + 单声道互斥；一秒内极速连点多只猫时，仅首只发猫叫点缀，
   *   后续连点交由清脆升调的五声音阶水滴音领唱，绝不产生密集吵闹的叠猫叫。
   */
  playCatHop(breed: CatBreedId): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastCatHopMs < 520) {
      // 返回 true 表示本拍已刻意让位给五声音阶连消音，不回退到振荡器合成猫叫
      return true;
    }
    this.lastCatHopMs = nowMs;
    this.lastVocalMs = nowMs;
    const pitch = (BREED_PITCH[breed] ?? 1.0) * (0.97 + Math.random() * 0.06);
    return this.playSample('catHop', {
      volume: 0.46,
      rate: pitch,
      monophonicVocal: true,
    });
  }

  playBlockedBump(): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVocalMs < 260) return true;
    this.lastVocalMs = nowMs;
    const rate = 0.96 + Math.random() * 0.08;
    return this.playSample('catBumpGrump', {
      volume: 0.5,
      rate,
      monophonicVocal: true,
    });
  }

  playSleepingRub(): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVocalMs < 260) return true;
    this.lastVocalMs = nowMs;
    return this.playSample('petNuzzle', {
      volume: 0.38,
      rate: 0.86,
      lowpassHz: 2400,
      monophonicVocal: true,
    });
  }

  playCatPerkUp(): boolean {
    if (this.masterMuted) return true;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (nowMs - this.lastVocalMs < 320) return true;
    this.lastVocalMs = nowMs;
    return this.playSample('petTrill', {
      volume: 0.48,
      rate: 1.12,
      monophonicVocal: true,
    });
  }

  playBoxSeal(skin: ContainerSkinId = 'standard_carton'): boolean {
    switch (skin) {
      case 'air_fryer':
        return this.playSample('sealAirfryer', { volume: 0.62, rate: 1.0, cooldownMs: 160 });
      case 'open_laptop':
        return this.playSample('sealKeyboard', { volume: 0.66, rate: 1.0, cooldownMs: 160 });
      case 'supermarket_bag':
      case 'lucky_pouch':
        return this.playSample('sealBag', { volume: 0.6, rate: 1.0, cooldownMs: 160 });
      case 'torn_shoebox':
      case 'felt_nest':
        return this.playSample('sealTape', {
          volume: 0.6,
          rate: 0.91,
          lowpassHz: 4200,
          cooldownMs: 160,
        });
      case 'standard_carton':
      default:
        return this.playSample('sealTape', { volume: 0.64, rate: 1.0, cooldownMs: 160 });
    }
  }

  playReceiptPrint(): boolean {
    return this.playSample('receiptPrinter', { volume: 0.62, rate: 1.0, cooldownMs: 300 });
  }

  playVictoryChime(): boolean {
    return this.playSample('victoryChime', { volume: 0.64, rate: 1.0, cooldownMs: 450 });
  }
}
