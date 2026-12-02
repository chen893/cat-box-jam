import type { CatBreedId, ContainerSkinId } from '@cat-box-jam/core';

interface BreedVoiceProfile {
  semitones: number;
  formantScale: number;
  duration: number;
}

const BREED_VOICE_PROFILES: Record<CatBreedId, BreedVoiceProfile> = {
  orange: { semitones: -2, formantScale: 0.94, duration: 0.25 },
  calico: { semitones: 3, formantScale: 1.06, duration: 0.22 },
  siamese: { semitones: 5, formantScale: 1.12, duration: 0.21 },
  cow: { semitones: 0, formantScale: 1.0, duration: 0.22 },
  void: { semitones: -4, formantScale: 0.9, duration: 0.26 },
};

/** C 大调五声音阶频率表（C5 -> E6 封顶） */
const PENTATONIC_HZ = [
  523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51,
] as const;

const MASTER_VOLUME = 0.85;
const THROTTLE_MS = 30;
const EPSILON_GAIN = 0.0001;
const RESUME_REPLAY_WINDOW_MS = 140;
const UNMUTE_RAMP_TIME_CONSTANT = 0.002;
const MUTE_RAMP_TIME_CONSTANT = 0.012;
const BATCH_PLOP_STEP_SEC = 0.072;

export interface BoxPlopItem {
  filled: number;
  capacity: number;
  comboCount: number;
}

interface PendingReplayItem {
  soundKey: string;
  throttleMs: number;
  queuedAtMs: number;
  play: (ctx: AudioContext, bus: GainNode) => void;
}

interface NoiseBurstOptions {
  start: number;
  duration: number;
  attack: number;
  peakGain: number;
  filterType: BiquadFilterType;
  startFreq: number;
  endFreq?: number;
  q?: number;
  bufferOffset?: number;
  highpassFreq?: number;
}

function getWallTimeMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * 100% 纯 Web Audio API 实时合成猫咖 ASMR 音效引擎（零外部音频资源，无常驻 BGM）
 * 内置防炸麦动态压缩总线（异常自动降级直连）、30ms 同类节流、首触恢复补播与节点自动断连。
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private pageHidden = typeof document !== 'undefined' && Boolean(document.hidden);
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayedAt = new Map<string, number>();
  private pendingReplays = new Map<string, PendingReplayItem>();
  private resumeInFlight = false;

  constructor() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.suspendForBackground();
        } else {
          this.pageHidden = false;
        }
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => {
        this.suspendForBackground();
      });
      window.addEventListener('beforeunload', () => {
        this.suspendForBackground();
      });
      window.addEventListener('pageshow', () => {
        if (typeof document === 'undefined' || !document.hidden) {
          this.pageHidden = false;
        }
      });
    }
  }

  private suspendForBackground(): void {
    this.pageHidden = true;
    this.pendingReplays.clear();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.pendingReplays.clear();
    }
    this.syncMasterGain();
  }

  toggleMuted(): boolean {
    this.muted = !this.muted;
    if (this.muted) {
      this.pendingReplays.clear();
    }
    this.syncMasterGain();
    return this.muted;
  }

  unlock(): void {
    if (this.pageHidden || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        return;
      }
    }

    if (!this.sfxBus && this.ctx) {
      const now = this.ctx.currentTime;
      const sfxBus = this.ctx.createGain();
      sfxBus.gain.setValueAtTime(1, now);

      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(this.muted ? 0 : MASTER_VOLUME, now);

      let connectedWithCompressor = false;
      try {
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-14, now);
        compressor.knee.setValueAtTime(18, now);
        compressor.ratio.setValueAtTime(6, now);
        compressor.attack.setValueAtTime(0.003, now);
        compressor.release.setValueAtTime(0.12, now);

        sfxBus.connect(compressor);
        compressor.connect(masterGain);
        connectedWithCompressor = true;
      } catch {
        try {
          sfxBus.disconnect();
        } catch {
          // ignore partial disconnect errors
        }
      }

      if (!connectedWithCompressor) {
        sfxBus.connect(masterGain);
      }
      masterGain.connect(this.ctx.destination);

      this.sfxBus = sfxBus;
      this.masterGain = masterGain;
    }

    if (this.ctx.state !== 'running') {
      this.triggerResume();
    }

    if (!this.noiseBuffer && this.ctx) {
      const length = Math.max(1, Math.floor(this.ctx.sampleRate * 1.0));
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.muted ? 0 : MASTER_VOLUME;
    const timeConstant = this.muted
      ? MUTE_RAMP_TIME_CONSTANT
      : UNMUTE_RAMP_TIME_CONSTANT;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, timeConstant);
  }

  private triggerResume(): void {
    if (!this.ctx || this.ctx.state === 'running' || this.resumeInFlight) {
      return;
    }
    this.resumeInFlight = true;
    void this.ctx
      .resume()
      .then(() => {
        this.resumeInFlight = false;
        this.flushPendingReplays();
      })
      .catch(() => {
        this.resumeInFlight = false;
        this.pendingReplays.clear();
      });
  }

  private flushPendingReplays(): void {
    if (this.pendingReplays.size === 0) return;
    const items = Array.from(this.pendingReplays.values());
    this.pendingReplays.clear();

    if (
      this.muted ||
      this.pageHidden ||
      !this.ctx ||
      !this.sfxBus ||
      this.ctx.state !== 'running'
    ) {
      return;
    }

    const nowWallMs = getWallTimeMs();
    for (const item of items) {
      if (nowWallMs - item.queuedAtMs > RESUME_REPLAY_WINDOW_MS) {
        continue;
      }
      const ready = this.ensureReady(item.soundKey, item.throttleMs);
      if (ready) {
        item.play(ready.ctx, ready.bus);
      }
    }
  }

  private ensureReady(
    soundKey: string,
    throttleMs = THROTTLE_MS,
  ): { ctx: AudioContext; bus: GainNode } | null {
    if (this.muted || this.pageHidden) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.sfxBus) {
      return null;
    }
    if (this.ctx.state !== 'running') {
      this.triggerResume();
      return null;
    }

    const nowMs = this.ctx.currentTime * 1000;
    const prevMs = this.lastPlayedAt.get(soundKey);
    if (
      prevMs !== undefined &&
      nowMs >= prevMs &&
      nowMs - prevMs < throttleMs
    ) {
      return null;
    }
    this.lastPlayedAt.set(soundKey, nowMs);

    return { ctx: this.ctx, bus: this.sfxBus };
  }

  private withReady(
    soundKey: string,
    play: (ctx: AudioContext, bus: GainNode) => void,
    opts?: { throttleMs?: number; replayOnResume?: boolean },
  ): void {
    const throttleMs = opts?.throttleMs ?? THROTTLE_MS;
    if (this.muted || this.pageHidden) return;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.sfxBus) {
      return;
    }
    if (this.ctx.state !== 'running') {
      if (opts?.replayOnResume) {
        this.pendingReplays.set(soundKey, {
          soundKey,
          throttleMs,
          queuedAtMs: getWallTimeMs(),
          play,
        });
      }
      this.triggerResume();
      return;
    }

    const ready = this.ensureReady(soundKey, throttleMs);
    if (!ready) return;
    play(ready.ctx, ready.bus);
  }

  private createVoiceGain(ctx: AudioContext, bus: GainNode, start: number): GainNode {
    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(1, start);
    voiceGain.connect(bus);
    return voiceGain;
  }

  private bindAutoDisconnect(
    lastSource: AudioScheduledSourceNode,
    voiceGain: GainNode,
  ): void {
    lastSource.onended = () => {
      try {
        voiceGain.disconnect();
      } catch {
        // ignore disconnect errors
      }
    };
  }

  private playNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    opts: NoiseBurstOptions,
  ): AudioBufferSourceNode | null {
    if (!this.noiseBuffer) return null;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    let head: AudioNode = src;
    if (opts.highpassFreq !== undefined) {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(opts.highpassFreq, opts.start);
      head.connect(hp);
      head = hp;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.startFreq, opts.start);
    if (opts.endFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, opts.endFreq),
        opts.start + opts.duration,
      );
    }
    if (opts.q !== undefined) {
      filter.Q.setValueAtTime(opts.q, opts.start);
    }

    const gain = ctx.createGain();
    const peakTime = opts.start + Math.min(opts.attack, opts.duration * 0.6);
    gain.gain.setValueAtTime(EPSILON_GAIN, opts.start);
    gain.gain.linearRampToValueAtTime(opts.peakGain, peakTime);
    gain.gain.exponentialRampToValueAtTime(
      EPSILON_GAIN,
      opts.start + opts.duration,
    );

    head.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    const maxOffset = Math.max(0, this.noiseBuffer.duration - opts.duration - 0.02);
    const offset = Math.min(opts.bufferOffset ?? 0, maxOffset);
    src.start(opts.start, offset);
    src.stop(opts.start + opts.duration + 0.015);
    return src;
  }

  /** 猫咪扭臀蓄力溜出：温和双共振峰奶萌猫叫（保留 5 品种音色个性） */
  playCatLaunch(breed: CatBreedId): void {
    this.withReady(
      'cat_launch',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const profile = BREED_VOICE_PROFILES[breed] ?? BREED_VOICE_PROFILES.cow;
        const dur = profile.duration;
        const fScale = profile.formantScale;
        const microDetune = 0.988 + Math.random() * 0.024;
        const baseFreq = 440 * Math.pow(2, profile.semitones / 12) * microDetune;

        // 声带激励：锯齿波经 2800Hz 低通预柔化，去除刺耳高频毛刺
        const vocalOsc = ctx.createOscillator();
        vocalOsc.type = 'sawtooth';
        vocalOsc.frequency.setValueAtTime(baseFreq * 0.86, now);
        vocalOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, now + dur * 0.38);
        vocalOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.96, now + dur);

        const preSoften = ctx.createBiquadFilter();
        preSoften.type = 'lowpass';
        preSoften.frequency.setValueAtTime(2800, now);
        preSoften.Q.setValueAtTime(0.7, now);

        // 并行双共振峰（F1 口腔开合 + F2 奶萌鼻腔韵味）
        const formant1 = ctx.createBiquadFilter();
        formant1.type = 'bandpass';
        formant1.Q.setValueAtTime(3.4, now);
        formant1.frequency.setValueAtTime(700 * fScale, now);
        formant1.frequency.exponentialRampToValueAtTime(1080 * fScale, now + dur * 0.38);
        formant1.frequency.exponentialRampToValueAtTime(660 * fScale, now + dur);

        const formant2 = ctx.createBiquadFilter();
        formant2.type = 'bandpass';
        formant2.Q.setValueAtTime(4.0, now);
        formant2.frequency.setValueAtTime(1750 * fScale, now);
        formant2.frequency.exponentialRampToValueAtTime(2400 * fScale, now + dur * 0.38);
        formant2.frequency.exponentialRampToValueAtTime(1480 * fScale, now + dur);

        const f1Gain = ctx.createGain();
        f1Gain.gain.setValueAtTime(0.74, now);
        const f2Gain = ctx.createGain();
        f2Gain.gain.setValueAtTime(0.4, now);

        // 温润基频三角波衬底，让“喵呜”更饱满软糯
        const bodyOsc = ctx.createOscillator();
        bodyOsc.type = 'triangle';
        bodyOsc.frequency.setValueAtTime(baseFreq * 0.86, now);
        bodyOsc.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, now + dur * 0.38);
        bodyOsc.frequency.exponentialRampToValueAtTime(baseFreq * 0.96, now + dur);

        const bodyFilter = ctx.createBiquadFilter();
        bodyFilter.type = 'lowpass';
        bodyFilter.frequency.setValueAtTime(1450, now);

        const bodyGain = ctx.createGain();
        bodyGain.gain.setValueAtTime(0.28, now);

        const voiceEnv = ctx.createGain();
        voiceEnv.gain.setValueAtTime(EPSILON_GAIN, now);
        voiceEnv.gain.linearRampToValueAtTime(0.21, now + 0.032);
        voiceEnv.gain.exponentialRampToValueAtTime(0.14, now + dur * 0.62);
        voiceEnv.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + dur);

        vocalOsc.connect(preSoften);
        preSoften.connect(formant1);
        preSoften.connect(formant2);
        formant1.connect(f1Gain);
        formant2.connect(f2Gain);
        f1Gain.connect(voiceEnv);
        f2Gain.connect(voiceEnv);

        bodyOsc.connect(bodyFilter);
        bodyFilter.connect(bodyGain);
        bodyGain.connect(voiceEnv);

        voiceEnv.connect(bus);

        this.bindAutoDisconnect(vocalOsc, voiceEnv);

        vocalOsc.start(now);
        bodyOsc.start(now);
        vocalOsc.stop(now + dur + 0.015);
        bodyOsc.stop(now + dur + 0.015);
      },
      { throttleMs: 520, replayOnResume: true },
    );
  }

  /** 撞臀回弹 + 折飞机耳哈气音效 ("咚 + 哈——") */
  playBlockedHiss(): void {
    this.withReady(
      'blocked_hiss',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);

        // 1. 软弹撞臀闷响（柔滑起音防咔哒声）
        const thump = ctx.createOscillator();
        const thumpGain = ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(168, now);
        thump.frequency.exponentialRampToValueAtTime(56, now + 0.115);

        thumpGain.gain.setValueAtTime(EPSILON_GAIN, now);
        thumpGain.gain.linearRampToValueAtTime(0.19, now + 0.008);
        thumpGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.13);

        thump.connect(thumpGain);
        thumpGain.connect(voiceGain);
        thump.start(now);
        thump.stop(now + 0.14);

        // 2. 飞机耳短促哈气白噪
        const hissSrc = this.playNoiseBurst(ctx, voiceGain, {
          start: now + 0.02,
          duration: 0.2,
          attack: 0.028,
          peakGain: 0.095,
          filterType: 'bandpass',
          startFreq: 3100,
          endFreq: 2350,
          q: 2.0,
          bufferOffset: 0.08,
        });

        this.bindAutoDisconnect(hissSrc ?? thump, voiceGain);
      },
      { replayOnResume: true },
    );
  }

  /** 误点呼呼睡猫：轻柔呼噜气泡声 */
  playSleepingPurr(): void {
    this.withReady(
      'sleeping_purr',
      (ctx, bus) => {
        const now = ctx.currentTime;

        const osc = ctx.createOscillator();
        const purrSub = ctx.createOscillator();
        const purrLfo = ctx.createOscillator();
        const lfoDepth = ctx.createGain();
        const tremoloGain = ctx.createGain();
        const envGain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(182, now);
        osc.frequency.linearRampToValueAtTime(222, now + 0.13);
        osc.frequency.linearRampToValueAtTime(170, now + 0.27);

        purrSub.type = 'sine';
        purrSub.frequency.setValueAtTime(91, now);
        purrSub.frequency.linearRampToValueAtTime(106, now + 0.13);
        purrSub.frequency.linearRampToValueAtTime(86, now + 0.27);

        const subGain = ctx.createGain();
        subGain.gain.setValueAtTime(0.42, now);

        // 24Hz 独立 tremoloGain 乘法调制（基准 1.0 ± 0.24，绝不过零），包络由 envGain 平滑归零
        tremoloGain.gain.setValueAtTime(1.0, now);
        purrLfo.type = 'sine';
        purrLfo.frequency.setValueAtTime(24, now);
        lfoDepth.gain.setValueAtTime(0.24, now);

        envGain.gain.setValueAtTime(EPSILON_GAIN, now);
        envGain.gain.linearRampToValueAtTime(0.095, now + 0.05);
        envGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.28);

        osc.connect(tremoloGain);
        purrSub.connect(subGain);
        subGain.connect(tremoloGain);
        purrLfo.connect(lfoDepth);
        lfoDepth.connect(tremoloGain.gain);
        tremoloGain.connect(envGain);
        envGain.connect(bus);

        this.bindAutoDisconnect(osc, envGain);

        osc.start(now);
        purrSub.start(now);
        purrLfo.start(now);
        osc.stop(now + 0.295);
        purrSub.stop(now + 0.295);
        purrLfo.stop(now + 0.295);
      },
      { replayOnResume: true },
    );
  }

  /** 睡猫惊醒 / 纸袋探头：清脆“咕喵！”上扬音 */
  playCatPerkUp(): void {
    this.withReady(
      'cat_perk_up',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);

        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(415, now);
        osc.frequency.exponentialRampToValueAtTime(850, now + 0.125);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(2600, now);

        gain.gain.setValueAtTime(EPSILON_GAIN, now);
        gain.gain.linearRampToValueAtTime(0.13, now + 0.018);
        gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.165);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(voiceGain);

        // 轻盈高八度闪光尾音
        const sparkle = ctx.createOscillator();
        const sparkleGain = ctx.createGain();
        sparkle.type = 'sine';
        sparkle.frequency.setValueAtTime(830, now + 0.015);
        sparkle.frequency.exponentialRampToValueAtTime(1260, now + 0.14);

        sparkleGain.gain.setValueAtTime(EPSILON_GAIN, now + 0.015);
        sparkleGain.gain.linearRampToValueAtTime(0.036, now + 0.035);
        sparkleGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.16);

        sparkle.connect(sparkleGain);
        sparkleGain.connect(voiceGain);

        this.bindAutoDisconnect(osc, voiceGain);

        osc.start(now);
        sparkle.start(now + 0.015);
        osc.stop(now + 0.18);
        sparkle.stop(now + 0.175);
      },
      { replayOnResume: true },
    );
  }

  private scheduleBoxPlopNote(
    ctx: AudioContext,
    bus: GainNode,
    startTime: number,
    filled: number,
    capacity: number,
    comboCount: number,
  ): void {
    const voiceGain = this.createVoiceGain(ctx, bus, startTime);

    const safeCombo = Math.max(1, Math.floor(comboCount));
    const safeCap = Math.max(1, capacity);
    const fillRatio = Math.min(1, Math.max(0, filled / safeCap));
    const fillStep = filled > 1 && fillRatio >= 0.66 ? 1 : 0;
    const noteIndex = Math.min(
      PENTATONIC_HZ.length - 1,
      Math.max(0, safeCombo - 1 + fillStep),
    );
    const targetFreq = PENTATONIC_HZ[noteIndex];

    // 1. 主音：圆润水滴弹性滑音
    const mainPeak = 0.185;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(targetFreq * (0.62 + fillRatio * 0.06), startTime);
    osc.frequency.exponentialRampToValueAtTime(targetFreq * 1.045, startTime + 0.048);
    osc.frequency.exponentialRampToValueAtTime(targetFreq, startTime + 0.095);

    gain.gain.setValueAtTime(EPSILON_GAIN, startTime);
    gain.gain.linearRampToValueAtTime(mainPeak, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, startTime + 0.195);

    osc.connect(gain);
    gain.connect(voiceGain);
    osc.start(startTime);
    osc.stop(startTime + 0.21);

    // 2. 轻柔入箱肉垫触底闷响
    const pad = ctx.createOscillator();
    const padGain = ctx.createGain();
    pad.type = 'sine';
    pad.frequency.setValueAtTime(195, startTime);
    pad.frequency.exponentialRampToValueAtTime(92, startTime + 0.055);
    padGain.gain.setValueAtTime(EPSILON_GAIN, startTime);
    padGain.gain.linearRampToValueAtTime(0.065, startTime + 0.006);
    padGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, startTime + 0.065);
    pad.connect(padGain);
    padGain.connect(voiceGain);
    pad.start(startTime);
    pad.stop(startTime + 0.075);

    let lastSource: AudioScheduledSourceNode = osc;

    // 3. 3 连击及以上叠加纯五度泛音（0.35 倍音量）拉满心流爽感
    if (safeCombo >= 3) {
      const fifthFreq = targetFreq * 1.5;
      const fifthOsc = ctx.createOscillator();
      const fifthGain = ctx.createGain();
      fifthOsc.type = 'sine';
      fifthOsc.frequency.setValueAtTime(fifthFreq * 0.94, startTime + 0.008);
      fifthOsc.frequency.exponentialRampToValueAtTime(fifthFreq, startTime + 0.045);

      fifthGain.gain.setValueAtTime(EPSILON_GAIN, startTime + 0.008);
      fifthGain.gain.linearRampToValueAtTime(mainPeak * 0.35, startTime + 0.024);
      fifthGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, startTime + 0.26);

      fifthOsc.connect(fifthGain);
      fifthGain.connect(voiceGain);
      fifthOsc.start(startTime + 0.008);
      fifthOsc.stop(startTime + 0.275);
      lastSource = fifthOsc;
    }

    this.bindAutoDisconnect(lastSource, voiceGain);
  }

  /** 钻箱肥臀粉肉垫蹬腿入箱声：C 大调五声音阶连击升调 + 水滴弹性滑音 */
  playBoxPlop(filled: number, capacity: number, comboCount = 1): void {
    this.withReady(
      'box_plop',
      (ctx, bus) => {
        this.scheduleBoxPlopNote(ctx, bus, ctx.currentTime, filled, capacity, comboCount);
      },
      { replayOnResume: true },
    );
  }

  /** 连锁入箱五声音阶批量错峰排程（整批单次外层节流，批内绝不互相吞音） */
  playBoxPlopBatch(items: ReadonlyArray<BoxPlopItem>): void {
    if (items.length === 0) return;
    const snapshot = items.map((item) => ({
      filled: item.filled,
      capacity: item.capacity,
      comboCount: item.comboCount,
    }));
    this.withReady(
      'box_plop',
      (ctx, bus) => {
        const now = ctx.currentTime;
        snapshot.forEach((item, idx) => {
          this.scheduleBoxPlopNote(
            ctx,
            bus,
            now + idx * BATCH_PLOP_STEP_SEC,
            item.filled,
            item.capacity,
            item.comboCount,
          );
        });
      },
      { replayOnResume: true },
    );
  }

  /** 封箱撕胶带 ASMR + 快递盖章（5 款奇葩容器差异化专属音色） */
  playBoxSealAsmr(skin: ContainerSkinId = 'standard_carton'): void {
    this.withReady(
      'box_seal',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);

        switch (skin) {
          case 'air_fryer': {
            // 空气炸锅金属双泛音“叮——！”（1318.5Hz + 2637Hz 慢衰减）
            this.playNoiseBurst(ctx, voiceGain, {
              start: now,
              duration: 0.014,
              attack: 0.002,
              peakGain: 0.05,
              filterType: 'highpass',
              startFreq: 3800,
              bufferOffset: 0.2,
            });

            const baseBell = ctx.createOscillator();
            const baseGain = ctx.createGain();
            baseBell.type = 'sine';
            baseBell.frequency.setValueAtTime(1318.5, now);
            baseGain.gain.setValueAtTime(EPSILON_GAIN, now);
            baseGain.gain.linearRampToValueAtTime(0.165, now + 0.004);
            baseGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.68);
            baseBell.connect(baseGain);
            baseGain.connect(voiceGain);
            baseBell.start(now);
            baseBell.stop(now + 0.7);

            const overtoneBell = ctx.createOscillator();
            const overtoneGain = ctx.createGain();
            overtoneBell.type = 'sine';
            overtoneBell.frequency.setValueAtTime(2637.0, now);
            overtoneGain.gain.setValueAtTime(EPSILON_GAIN, now);
            overtoneGain.gain.linearRampToValueAtTime(0.085, now + 0.003);
            overtoneGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.48);
            overtoneBell.connect(overtoneGain);
            overtoneGain.connect(voiceGain);
            overtoneBell.start(now);
            overtoneBell.stop(now + 0.5);

            this.bindAutoDisconnect(baseBell, voiceGain);
            return;
          }

          case 'open_laptop': {
            // 机械键盘青轴 3 连敲（短促高通脉冲 + 柔化方波微音 + 键帽触底）
            const offsets = [0, 0.068, 0.13];
            const pitches = [1520, 1740, 1960];
            let lastThock: OscillatorNode | null = null;

            for (let i = 0; i < offsets.length; i++) {
              const t = now + offsets[i];
              this.playNoiseBurst(ctx, voiceGain, {
                start: t,
                duration: 0.018,
                attack: 0.002,
                peakGain: 0.115,
                filterType: 'bandpass',
                startFreq: 4500 + i * 260,
                q: 1.6,
                highpassFreq: 3200,
                bufferOffset: 0.05 * i,
              });

              const click = ctx.createOscillator();
              const lp = ctx.createBiquadFilter();
              const cGain = ctx.createGain();
              click.type = 'square';
              click.frequency.setValueAtTime(pitches[i], t);
              click.frequency.exponentialRampToValueAtTime(920, t + 0.022);
              lp.type = 'lowpass';
              lp.frequency.setValueAtTime(3600, t);
              cGain.gain.setValueAtTime(EPSILON_GAIN, t);
              cGain.gain.linearRampToValueAtTime(0.048, t + 0.002);
              cGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + 0.026);
              click.connect(lp);
              lp.connect(cGain);
              cGain.connect(voiceGain);
              click.start(t);
              click.stop(t + 0.032);

              const thock = ctx.createOscillator();
              const thockGain = ctx.createGain();
              thock.type = 'triangle';
              thock.frequency.setValueAtTime(320 + i * 24, t + 0.01);
              thock.frequency.exponentialRampToValueAtTime(145, t + 0.044);
              thockGain.gain.setValueAtTime(EPSILON_GAIN, t + 0.01);
              thockGain.gain.linearRampToValueAtTime(0.085, t + 0.014);
              thockGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + 0.048);
              thock.connect(thockGain);
              thockGain.connect(voiceGain);
              thock.start(t + 0.01);
              thock.stop(t + 0.055);
              lastThock = thock;
            }

            if (lastThock) {
              this.bindAutoDisconnect(lastThock, voiceGain);
            }
            return;
          }

          case 'torn_shoebox':
          case 'felt_nest': {
            // 破鞋盒：纸盒盖子合上的温暖闷响“咔咚” + 轻柔胶带声
            this.playNoiseBurst(ctx, voiceGain, {
              start: now,
              duration: 0.038,
              attack: 0.005,
              peakGain: 0.095,
              filterType: 'bandpass',
              startFreq: 900,
              endFreq: 620,
              q: 1.9,
              bufferOffset: 0.12,
            });

            const flap = ctx.createOscillator();
            const flapGain = ctx.createGain();
            flap.type = 'triangle';
            flap.frequency.setValueAtTime(285, now);
            flap.frequency.exponentialRampToValueAtTime(138, now + 0.05);
            flapGain.gain.setValueAtTime(EPSILON_GAIN, now);
            flapGain.gain.linearRampToValueAtTime(0.11, now + 0.006);
            flapGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.06);
            flap.connect(flapGain);
            flapGain.connect(voiceGain);
            flap.start(now);
            flap.stop(now + 0.07);

            // 盖子落位空腔“咚”
            const lidStart = now + 0.075;
            const lid = ctx.createOscillator();
            const lidFilter = ctx.createBiquadFilter();
            const lidGain = ctx.createGain();
            lid.type = 'sine';
            lid.frequency.setValueAtTime(155, lidStart);
            lid.frequency.exponentialRampToValueAtTime(68, lidStart + 0.125);
            lidFilter.type = 'lowpass';
            lidFilter.frequency.setValueAtTime(420, lidStart);
            lidGain.gain.setValueAtTime(EPSILON_GAIN, lidStart);
            lidGain.gain.linearRampToValueAtTime(0.2, lidStart + 0.009);
            lidGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, lidStart + 0.145);
            lid.connect(lidFilter);
            lidFilter.connect(lidGain);
            lidGain.connect(voiceGain);
            lid.start(lidStart);
            lid.stop(lidStart + 0.16);

            // 轻声胶带条贴合
            const tapeSrc = this.playNoiseBurst(ctx, voiceGain, {
              start: now + 0.155,
              duration: 0.14,
              attack: 0.02,
              peakGain: 0.085,
              filterType: 'bandpass',
              startFreq: 1450,
              endFreq: 2950,
              q: 2.8,
              bufferOffset: 0.32,
            });

            this.bindAutoDisconnect(tapeSrc ?? lid, voiceGain);
            return;
          }

          case 'supermarket_bag':
          case 'lucky_pouch': {
            // 超市塑料袋：双段高频沙沙抖动声 + 轻快系袋声
            this.playNoiseBurst(ctx, voiceGain, {
              start: now,
              duration: 0.125,
              attack: 0.018,
              peakGain: 0.11,
              filterType: 'bandpass',
              startFreq: 2600,
              endFreq: 5400,
              q: 2.4,
              highpassFreq: 1800,
              bufferOffset: 0.05,
            });

            this.playNoiseBurst(ctx, voiceGain, {
              start: now + 0.095,
              duration: 0.135,
              attack: 0.02,
              peakGain: 0.1,
              filterType: 'bandpass',
              startFreq: 3400,
              endFreq: 6200,
              q: 2.8,
              highpassFreq: 2200,
              bufferOffset: 0.28,
            });

            // 轻快系袋收口
            const tieStart = now + 0.22;
            this.playNoiseBurst(ctx, voiceGain, {
              start: tieStart,
              duration: 0.09,
              attack: 0.014,
              peakGain: 0.07,
              filterType: 'bandpass',
              startFreq: 1850,
              endFreq: 4200,
              q: 3.4,
              bufferOffset: 0.52,
            });

            const knot = ctx.createOscillator();
            const knotGain = ctx.createGain();
            knot.type = 'sine';
            knot.frequency.setValueAtTime(380, tieStart + 0.02);
            knot.frequency.exponentialRampToValueAtTime(640, tieStart + 0.085);
            knotGain.gain.setValueAtTime(EPSILON_GAIN, tieStart + 0.02);
            knotGain.gain.linearRampToValueAtTime(0.085, tieStart + 0.032);
            knotGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, tieStart + 0.095);
            knot.connect(knotGain);
            knotGain.connect(voiceGain);
            knot.start(tieStart + 0.02);
            knot.stop(tieStart + 0.11);

            this.bindAutoDisconnect(knot, voiceGain);
            return;
          }

          case 'standard_carton':
          default: {
            // 标准瓦楞纸箱：层次感“滋啦——”封箱胶带带通扫频 + 结实低频“啪”盖章
            this.playNoiseBurst(ctx, voiceGain, {
              start: now,
              duration: 0.225,
              attack: 0.028,
              peakGain: 0.145,
              filterType: 'bandpass',
              startFreq: 1150,
              endFreq: 3650,
              q: 2.6,
              bufferOffset: 0.02,
            });

            // 胶带表层脆亮纤维光泽
            this.playNoiseBurst(ctx, voiceGain, {
              start: now + 0.015,
              duration: 0.195,
              attack: 0.03,
              peakGain: 0.055,
              filterType: 'bandpass',
              startFreq: 3400,
              endFreq: 5100,
              q: 1.9,
              highpassFreq: 2600,
              bufferOffset: 0.35,
            });

            // 紧随其后的结实快递红章“啪！”
            const stampStart = now + 0.215;
            const stamp = ctx.createOscillator();
            const sGain = ctx.createGain();
            stamp.type = 'triangle';
            stamp.frequency.setValueAtTime(215, stampStart);
            stamp.frequency.exponentialRampToValueAtTime(62, stampStart + 0.115);

            sGain.gain.setValueAtTime(EPSILON_GAIN, stampStart);
            sGain.gain.linearRampToValueAtTime(0.21, stampStart + 0.008);
            sGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, stampStart + 0.13);

            stamp.connect(sGain);
            sGain.connect(voiceGain);
            stamp.start(stampStart);
            stamp.stop(stampStart + 0.145);

            this.playNoiseBurst(ctx, voiceGain, {
              start: stampStart,
              duration: 0.036,
              attack: 0.004,
              peakGain: 0.085,
              filterType: 'bandpass',
              startFreq: 920,
              endFreq: 680,
              q: 1.5,
              bufferOffset: 0.6,
            });

            this.bindAutoDisconnect(stamp, voiceGain);
          }
        }
      },
      { replayOnResume: true },
    );
  }

  /** 按钮点击 / 切换弹窗：极轻柔的温润木片/纸卡触碰微音效 */
  playUiTick(): void {
    this.withReady(
      'ui_tick',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);

        const wood = ctx.createOscillator();
        const woodGain = ctx.createGain();
        wood.type = 'sine';
        wood.frequency.setValueAtTime(680, now);
        wood.frequency.exponentialRampToValueAtTime(410, now + 0.028);

        woodGain.gain.setValueAtTime(EPSILON_GAIN, now);
        woodGain.gain.linearRampToValueAtTime(0.072, now + 0.003);
        woodGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.034);

        wood.connect(woodGain);
        woodGain.connect(voiceGain);
        wood.start(now);
        wood.stop(now + 0.042);

        this.playNoiseBurst(ctx, voiceGain, {
          start: now,
          duration: 0.018,
          attack: 0.002,
          peakGain: 0.03,
          filterType: 'bandpass',
          startFreq: 1950,
          q: 2.2,
          bufferOffset: 0.42,
        });

        this.bindAutoDisconnect(wood, voiceGain);
      },
      { replayOnResume: true },
    );
  }

  /** 热敏快递面单打印吐纸声（约 300ms 细腻步进脉冲滤波白噪）+ 结尾质检盖章“啪” */
  playReceiptPrint(): void {
    this.withReady(
      'receipt_print',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);

        const feedDuration = 0.295;
        const stepCount = 12;
        const stepInterval = feedDuration / stepCount;

        // 1. 细腻步进脉冲滤波白噪（热敏纸步进走纸质感）
        if (this.noiseBuffer) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;

          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(950, now);

          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2550, now);
          bp.frequency.linearRampToValueAtTime(2950, now + feedDuration);
          bp.Q.setValueAtTime(2.2, now);

          const feedGain = ctx.createGain();
          feedGain.gain.setValueAtTime(EPSILON_GAIN, now);
          for (let i = 0; i < stepCount; i++) {
            const t = now + i * stepInterval;
            const accent = i % 2 === 0 ? 0.078 : 0.056;
            feedGain.gain.linearRampToValueAtTime(accent, t + 0.004);
            feedGain.gain.linearRampToValueAtTime(0.022, t + stepInterval * 0.78);
          }
          feedGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + feedDuration + 0.015);

          src.connect(hp);
          hp.connect(bp);
          bp.connect(feedGain);
          feedGain.connect(voiceGain);

          src.start(now, 0.1);
          src.stop(now + feedDuration + 0.025);
        }

        // 微弱柔和的步进马达嗡鸣衬底
        const motor = ctx.createOscillator();
        const motorLp = ctx.createBiquadFilter();
        const motorGain = ctx.createGain();
        motor.type = 'triangle';
        motor.frequency.setValueAtTime(360, now);
        motor.frequency.linearRampToValueAtTime(415, now + feedDuration);
        motorLp.type = 'lowpass';
        motorLp.frequency.setValueAtTime(900, now);
        motorGain.gain.setValueAtTime(EPSILON_GAIN, now);
        motorGain.gain.linearRampToValueAtTime(0.018, now + 0.025);
        motorGain.gain.setValueAtTime(0.018, now + feedDuration - 0.03);
        motorGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + feedDuration + 0.01);

        motor.connect(motorLp);
        motorLp.connect(motorGain);
        motorGain.connect(voiceGain);
        motor.start(now);
        motor.stop(now + feedDuration + 0.02);

        // 2. 结尾轻脆“啪”一下质检盖章声
        const stampStart = now + 0.315;
        const stamp = ctx.createOscillator();
        const stampGain = ctx.createGain();
        stamp.type = 'triangle';
        stamp.frequency.setValueAtTime(255, stampStart);
        stamp.frequency.exponentialRampToValueAtTime(86, stampStart + 0.082);

        stampGain.gain.setValueAtTime(EPSILON_GAIN, stampStart);
        stampGain.gain.linearRampToValueAtTime(0.155, stampStart + 0.006);
        stampGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, stampStart + 0.095);

        stamp.connect(stampGain);
        stampGain.connect(voiceGain);
        stamp.start(stampStart);
        stamp.stop(stampStart + 0.11);

        this.playNoiseBurst(ctx, voiceGain, {
          start: stampStart,
          duration: 0.032,
          attack: 0.003,
          peakGain: 0.082,
          filterType: 'bandpass',
          startFreq: 1450,
          endFreq: 1100,
          q: 1.8,
          bufferOffset: 0.55,
        });

        this.bindAutoDisconnect(stamp, voiceGain);
      },
      { throttleMs: 60 },
    );
  }

  /** 4/5 红光炸毛预警心跳提示音（温润双拍，杜绝锯齿刺耳感） */
  playWarningPulse(): void {
    this.withReady('warning_pulse', (ctx, bus) => {
      const now = ctx.currentTime;
      const voiceGain = this.createVoiceGain(ctx, bus, now);

      const pulseFreqs = [310, 415];
      let lastOsc: OscillatorNode | null = null;
      for (let i = 0; i < pulseFreqs.length; i++) {
        const freq = pulseFreqs[i];
        const t = now + i * 0.12;
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.095);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1150, t);

        gain.gain.setValueAtTime(EPSILON_GAIN, t);
        gain.gain.linearRampToValueAtTime(0.105, t + 0.012);
        gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + 0.105);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(voiceGain);
        osc.start(t);
        osc.stop(t + 0.115);
        lastOsc = osc;
      }

      if (lastOsc) {
        this.bindAutoDisconnect(lastOsc, voiceGain);
      }
    });
  }

  /** 通关欢快三和弦琶音 */
  playVictoryFanfare(): void {
    this.withReady(
      'victory_fanfare',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);
        const notes = [523.25, 659.25, 783.99, 1046.5];
        let lastSource: OscillatorNode | null = null;

        for (let idx = 0; idx < notes.length; idx++) {
          const freq = notes[idx];
          const t = now + idx * 0.085;
          const isLast = idx === notes.length - 1;
          const decay = isLast ? 0.48 : 0.34;

          const osc = ctx.createOscillator();
          const lp = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t);

          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(3200, t);

          gain.gain.setValueAtTime(EPSILON_GAIN, t);
          gain.gain.linearRampToValueAtTime(0.145, t + 0.018);
          gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + decay);

          osc.connect(lp);
          lp.connect(gain);
          gain.connect(voiceGain);
          osc.start(t);
          osc.stop(t + decay + 0.015);
          lastSource = osc;

          if (isLast) {
            const shimmer = ctx.createOscillator();
            const shimmerGain = ctx.createGain();
            shimmer.type = 'sine';
            shimmer.frequency.setValueAtTime(freq * 2, t);
            shimmerGain.gain.setValueAtTime(EPSILON_GAIN, t);
            shimmerGain.gain.linearRampToValueAtTime(0.045, t + 0.025);
            shimmerGain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + 0.54);
            shimmer.connect(shimmerGain);
            shimmerGain.connect(voiceGain);
            shimmer.start(t);
            shimmer.stop(t + 0.56);
            lastSource = shimmer;
          }
        }

        if (lastSource) {
          this.bindAutoDisconnect(lastSource, voiceGain);
        }
      },
      { throttleMs: 60 },
    );
  }

  /** 5 垫爆满惜败委屈滑音 */
  playDeadEndSigh(): void {
    this.withReady(
      'dead_end_sigh',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);
        const notes = [392, 349.23, 311.13];
        let lastOsc: OscillatorNode | null = null;

        for (let idx = 0; idx < notes.length; idx++) {
          const freq = notes[idx];
          const t = now + idx * 0.135;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, t);
          osc.frequency.linearRampToValueAtTime(freq * 0.91, t + 0.135);

          gain.gain.setValueAtTime(EPSILON_GAIN, t);
          gain.gain.linearRampToValueAtTime(0.125, t + 0.018);
          gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, t + 0.175);

          osc.connect(gain);
          gain.connect(voiceGain);
          osc.start(t);
          osc.stop(t + 0.19);
          lastOsc = osc;
        }

        if (lastOsc) {
          this.bindAutoDisconnect(lastOsc, voiceGain);
        }
      },
      { throttleMs: 60 },
    );
  }

  /** 撸猫顺毛轻蹭 ASMR 短噪（速度越高滤波越清亮，75ms 节流） */
  playFurBrush(speed01: number): void {
    this.withReady(
      'fur_brush',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);
        const s = Math.max(0.1, Math.min(1, speed01));
        const src = this.playNoiseBurst(ctx, voiceGain, {
          start: now,
          duration: 0.065,
          attack: 0.012,
          peakGain: 0.045 + s * 0.03,
          filterType: 'bandpass',
          startFreq: 860 + s * 420,
          endFreq: 680 + s * 220,
          q: 1.4,
          highpassFreq: 320,
        });
        if (src) {
          this.bindAutoDisconnect(src, voiceGain);
        }
      },
      { throttleMs: 75 },
    );
  }

  /** 撸猫开心度阶梯水滴五声音阶提示 */
  playBlissStep(stepIndex: number): void {
    this.withReady(
      'bliss_step',
      (ctx, bus) => {
        const now = ctx.currentTime;
        const voiceGain = this.createVoiceGain(ctx, bus, now);
        const idx = Math.max(0, Math.min(PENTATONIC_HZ.length - 1, stepIndex));
        const freq = PENTATONIC_HZ[idx];
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime(freq * 1.04, now + 0.09);

        gain.gain.setValueAtTime(EPSILON_GAIN, now);
        gain.gain.linearRampToValueAtTime(0.085, now + 0.012);
        gain.gain.exponentialRampToValueAtTime(EPSILON_GAIN, now + 0.14);

        osc.connect(gain);
        gain.connect(voiceGain);
        osc.start(now);
        osc.stop(now + 0.16);
        this.bindAutoDisconnect(osc, voiceGain);
      },
      { throttleMs: 80 },
    );
  }
}
