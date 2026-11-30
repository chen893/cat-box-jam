import type { AudioBackend, SfxId } from '@aurora-voxel/audio';

/**
 * Mastering Web Audio Backend:
 * - StereoPannerNode per-voice spatial positioning
 * - Master HighPass (35Hz) + DynamicsCompressorNode preventing clip distortion on mass shatters
 * - Seamless looping Aurora Nebula Ambience Bed with smooth highlight ducking
 * - Auto-resumes suspended/interrupted iOS Safari context so the first click never drops!
 */
export class WebAudioBackend implements AudioBackend {
  private ctx: AudioContext | null = null;
  private sfxBus: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambienceSrc: AudioBufferSourceNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmSrc: AudioBufferSourceNode | null = null;
  private bgmLoaded = false;
  private fanfareBuf: AudioBuffer | null = null;
  private buffers = new Map<SfxId, AudioBuffer>();
  private rawBank: Record<SfxId, Float32Array> | null = null;
  private sampleRate = 44100;
  private ambienceMuted = false;

  registerBank(bank: Record<SfxId, Float32Array>, sampleRate: number): void {
    this.rawBank = bank;
    this.sampleRate = sampleRate;
  }

  unlock(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const masterHp = this.ctx.createBiquadFilter();
      masterHp.type = 'highpass';
      masterHp.frequency.value = 35;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.08;

      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = 0.72;

      this.ambienceGain = this.ctx.createGain();
      this.ambienceGain.gain.value = this.ambienceMuted ? 0.0001 : 0.14;

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = this.ambienceMuted ? 0.0001 : 0.28;

      this.sfxBus.connect(masterHp);
      this.ambienceGain.connect(masterHp);
      this.bgmGain.connect(masterHp);
      masterHp.connect(comp);
      comp.connect(this.ctx.destination);
    }

    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
    }

    if (this.rawBank && this.buffers.size === 0) {
      for (const [id, samples] of Object.entries(this.rawBank) as Array<[SfxId, Float32Array]>) {
        const buf = this.ctx.createBuffer(1, samples.length, this.sampleRate);
        buf.copyToChannel(samples as Float32Array<ArrayBuffer>, 0);
        this.buffers.set(id, buf);
      }
    }

    if (!this.bgmLoaded) {
      this.bgmLoaded = true;
      void this.loadStudioTracks();
    }
  }

  private async loadStudioTracks(): Promise<void> {
    if (!this.ctx) return;
    try {
      const [bgmResp, fanfareResp] = await Promise.all([
        fetch('./audio/bgm_raid.mp3'),
        fetch('./audio/sfx_extract_fanfare.mp3'),
      ]);
      if (bgmResp.ok && this.ctx && this.bgmGain && !this.bgmSrc) {
        const ab = await bgmResp.arrayBuffer();
        const decoded = await this.ctx.decodeAudioData(ab);
        const src = this.ctx.createBufferSource();
        src.buffer = decoded;
        src.loop = true;
        src.connect(this.bgmGain);
        src.start();
        this.bgmSrc = src;
      }
      if (fanfareResp.ok && this.ctx) {
        const ab = await fanfareResp.arrayBuffer();
        this.fanfareBuf = await this.ctx.decodeAudioData(ab);
      }
    } catch {
      // Graceful fallback to procedural Web Audio ambience when offline/file unavailable
    }
  }

  playStudioFanfare(volume = 0.78): void {
    if (!this.ctx || !this.sfxBus || !this.fanfareBuf || this.ambienceMuted) return;
    if (this.ctx.state !== 'running') void this.ctx.resume();
    this.duckAmbience(1800);
    const src = this.ctx.createBufferSource();
    const g = this.ctx.createGain();
    src.buffer = this.fanfareBuf;
    g.gain.value = volume;
    src.connect(g);
    g.connect(this.sfxBus);
    src.start();
  }

  startAmbience(id: SfxId): void {
    if (!this.ctx || !this.ambienceGain || this.ambienceSrc) return;
    const buf = this.buffers.get(id);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.connect(this.ambienceGain);
    src.start();
    this.ambienceSrc = src;
  }

  setAmbienceMuted(muted: boolean): void {
    this.ambienceMuted = muted;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.ambienceGain) {
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(muted ? 0.0001 : 0.14, now, 0.04);
    }
    if (this.bgmGain) {
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(muted ? 0.0001 : 0.28, now, 0.05);
    }
  }

  duckAmbience(durationMs: number): void {
    if (!this.ctx || this.ambienceMuted) return;
    const now = this.ctx.currentTime;
    if (this.ambienceGain) {
      this.ambienceGain.gain.cancelScheduledValues(now);
      this.ambienceGain.gain.setTargetAtTime(0.05, now, 0.015);
      this.ambienceGain.gain.setTargetAtTime(0.14, now + durationMs / 1000, 0.08);
    }
    if (this.bgmGain) {
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setTargetAtTime(0.11, now, 0.02);
      this.bgmGain.gain.setTargetAtTime(0.28, now + durationMs / 1000, 0.12);
    }
  }

  play(id: SfxId, volume: number, playbackRate: number, pan = 0): void {
    if (!this.ctx || !this.sfxBus) return;
    if (this.ctx.state !== 'running') {
      void this.ctx.resume();
    }
    const buffer = this.buffers.get(id);
    if (!buffer) return;
    const src = this.ctx.createBufferSource();
    const gain = this.ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = playbackRate;
    gain.gain.value = Math.max(0.0001, volume * 0.72);

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-0.75, Math.min(0.75, pan));
      src.connect(gain);
      gain.connect(panner);
      panner.connect(this.sfxBus);
    } else {
      src.connect(gain);
      gain.connect(this.sfxBus);
    }
    src.start();
  }
}
