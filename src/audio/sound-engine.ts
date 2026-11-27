import type { CatBreedId, ContainerSkinId } from '../core/types.ts';

const BREED_PITCH_SEMITONES: Record<CatBreedId, number> = {
  orange: -2,
  calico: 3,
  siamese: 5,
  cow: 0,
  void: -4,
};

/**
 * 100% 纯 Web Audio API 实时合成音效引擎（零外部音频资源）
 * 首次用户交互自动解锁 AudioContext，支持静音开关。
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;
  private noiseBuffer: AudioBuffer | null = null;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMuted(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const length = Math.floor(this.ctx.sampleRate * 0.6);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
  }

  private ensureReady(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state !== 'running') {
      return null;
    }
    return this.ctx;
  }

  /** 猫咪扭臀蓄力溜出：轻快真猫颤音喵呜 */
  playCatLaunch(breed: CatBreedId): void {
    const ctx = this.ensureReady();
    if (!ctx) return;

    const now = ctx.currentTime;
    const semi = BREED_PITCH_SEMITONES[breed] ?? 0;
    const baseFreq = 520 * Math.pow(2, semi / 12);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.38, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.05, now + 0.2);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  /** 撞臀回弹 + 折飞机耳哈气音效 ("咚 + 哈——") */
  playBlockedHiss(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. 撞臀闷响
    const thump = ctx.createOscillator();
    const thumpGain = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(165, now);
    thump.frequency.exponentialRampToValueAtTime(58, now + 0.11);
    thumpGain.gain.setValueAtTime(0.2, now);
    thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    thump.connect(thumpGain);
    thumpGain.connect(ctx.destination);
    thump.start(now);
    thump.stop(now + 0.13);

    // 2. 飞机耳短促哈气白噪
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2900, now + 0.03);
      filter.Q.setValueAtTime(2.2, now + 0.03);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now + 0.02);
      nGain.gain.linearRampToValueAtTime(0.11, now + 0.05);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now + 0.02);
      src.stop(now + 0.23);
    }
  }

  /** 误点呼呼睡猫：轻柔呼噜气泡声 */
  playSleepingPurr(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.linearRampToValueAtTime(230, now + 0.12);
    osc.frequency.linearRampToValueAtTime(175, now + 0.24);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  /** 睡猫惊醒 / 纸袋探头：清脆“咕喵！”上扬音 */
  playCatPerkUp(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.13);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** 钻箱肥臀粉肉垫蹬腿入箱声 */
  playBoxPlop(filled: number, capacity: number): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    const ratio = filled / Math.max(1, capacity);
    const pitch = 300 + ratio * 180;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(pitch * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + 0.09);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  /** 封箱撕胶带 ASMR + 快递盖章（支持奇葩容器专属反馈音色） */
  playBoxSealAsmr(skin: ContainerSkinId = 'standard_carton'): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (skin === 'air_fryer') {
      // 空气炸锅清脆“叮——！”
      const bell = ctx.createOscillator();
      const bGain = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(1318.5, now);
      bGain.gain.setValueAtTime(0.16, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
      bell.connect(bGain);
      bGain.connect(ctx.destination);
      bell.start(now);
      bell.stop(now + 0.43);
      return;
    }

    if (skin === 'open_laptop') {
      // 机械键盘青轴连敲咔哒声
      for (let i = 0; i < 3; i++) {
        const t = now + i * 0.055;
        const click = ctx.createOscillator();
        const cGain = ctx.createGain();
        click.type = 'square';
        click.frequency.setValueAtTime(1100 + i * 240, t);
        cGain.gain.setValueAtTime(0.09, t);
        cGain.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
        click.connect(cGain);
        cGain.connect(ctx.destination);
        click.start(t);
        click.stop(t + 0.045);
      }
      return;
    }

    // 标准瓦楞纸箱 / 破鞋盒 / 塑料袋：标志性封箱胶带撕拉 ASMR + 盖章低音
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      const startF = skin === 'supermarket_bag' ? 2200 : 1400;
      const endF = skin === 'supermarket_bag' ? 5200 : 3800;
      filter.frequency.setValueAtTime(startF, now);
      filter.frequency.exponentialRampToValueAtTime(endF, now + 0.2);
      filter.Q.setValueAtTime(3.2, now);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.15, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.24);
    }

    // 紧随其后的快递红章“啪！”盖章声
    const stamp = ctx.createOscillator();
    const sGain = ctx.createGain();
    stamp.type = 'triangle';
    stamp.frequency.setValueAtTime(220, now + 0.2);
    stamp.frequency.exponentialRampToValueAtTime(75, now + 0.31);
    sGain.gain.setValueAtTime(0.001, now + 0.19);
    sGain.gain.linearRampToValueAtTime(0.18, now + 0.21);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    stamp.connect(sGain);
    sGain.connect(ctx.destination);
    stamp.start(now + 0.19);
    stamp.stop(now + 0.33);
  }

  /** 4/5 红光炸毛预警心跳提示音 */
  playWarningPulse(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    for (let i = 0; i < 2; i++) {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(330 + i * 110, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.095);
    }
  }

  /** 通关欢快三和弦琶音 */
  playVictoryFanfare(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.085;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.15, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.36);
    });
  }

  /** 5 垫爆满惜败委屈滑音 */
  playDeadEndSigh(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392, 349.23, 311.13];

    notes.forEach((freq, idx) => {
      const t = now + idx * 0.13;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.linearRampToValueAtTime(freq * 0.92, t + 0.12);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }
}
