import { bakeSfxBank, SAMPLE_RATE, type SfxId } from './synth.ts';

export interface AudioBackend {
  unlock(): void;
  registerBank(bank: Record<SfxId, Float32Array>, sampleRate: number): void;
  play(id: SfxId, volume: number, playbackRate: number, pan?: number): void;
  startAmbience?(id: SfxId): void;
  setAmbienceMuted?(muted: boolean): void;
  duckAmbience?(durationMs: number): void;
}

// D-major pentatonic climb for satisfying voxel demolition chains!
const PENTATONIC_RATIOS = [1.0, 1.122, 1.26, 1.498, 1.682, 2.0, 2.245, 2.52];

export class SoundEngine {
  private readonly backend: AudioBackend;
  private initialized = false;
  private muted = false;
  private lastPlayedAt = new Map<SfxId, number>();
  private breakCombo = 0;
  private lastBreakMs = 0;
  private shotRoundRobin = 0;
  private ceramicRoundRobin = 0;
  private stoneRoundRobin = 0;
  private jitterStep = 0;

  constructor(backend: AudioBackend) {
    this.backend = backend;
  }

  unlock(): void {
    try {
      if (!this.initialized) {
        const bank = bakeSfxBank();
        this.backend.registerBank(bank, SAMPLE_RATE);
        this.initialized = true;
      }
      this.backend.unlock();
      if (!this.muted) {
        this.backend.startAmbience?.('aurora_ambience_bed');
      }
    } catch {
      // Never block gameplay if audio context is unavailable
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.backend.setAmbienceMuted?.(muted);
  }

  isMuted(): boolean {
    return this.muted;
  }

  private microJitter(): number {
    this.jitterStep = (this.jitterStep + 1) % 7;
    return 0.975 + this.jitterStep * 0.0085;
  }

  play(
    id: SfxId,
    nowMs: number,
    volume = 1.0,
    playbackRate = 1.0,
    minIntervalMs = 28,
    pan = 0,
  ): void {
    if (this.muted || !this.initialized) return;
    const prev = this.lastPlayedAt.get(id) ?? -9999;
    if (nowMs - prev < minIntervalMs) return;
    this.lastPlayedAt.set(id, nowMs);
    try {
      this.backend.play(id, volume, playbackRate, Math.max(-0.75, Math.min(0.75, pan)));
    } catch {
      // Silent degrade
    }
  }

  playShot(nowMs: number, overcharge: boolean, pan = 0): void {
    if (overcharge) {
      this.play('pistol_overcharge', nowMs, 0.95, 1.0, 45, pan);
      return;
    }
    const pool: SfxId[] = ['pistol_shot_0', 'pistol_shot_1', 'pistol_shot_2'];
    const id = pool[this.shotRoundRobin % pool.length]!;
    this.shotRoundRobin++;
    this.play(id, nowMs, 0.78, this.microJitter(), 45, pan);
  }

  playHighlight(
    id: 'parry_chime' | 'grenade_boom' | 'heavy_blast' | 'boss_slam' | 'victory_fanfare' | 'defeat_toll',
    nowMs: number,
    pan = 0,
  ): void {
    this.play(id, nowMs, 1.0, 1.0, 40, pan);
    if (!this.muted && this.initialized) {
      this.backend.duckAmbience?.(280);
    }
  }

  /** Musical D-major pentatonic climbing voxel/ceramic demolition cascade */
  playVoxelBreak(nowMs: number, isStone: boolean, pan = 0): void {
    if (nowMs - this.lastBreakMs < 32) return;
    if (nowMs - this.lastBreakMs > 460) {
      this.breakCombo = 0;
    } else {
      this.breakCombo = Math.min(PENTATONIC_RATIOS.length - 1, this.breakCombo + 1);
    }
    this.lastBreakMs = nowMs;

    const pitch = PENTATONIC_RATIOS[this.breakCombo]! * (0.985 + (this.breakCombo % 2) * 0.02);
    if (isStone) {
      const id: SfxId = this.stoneRoundRobin % 2 === 0 ? 'stone_break_0' : 'stone_break_1';
      this.stoneRoundRobin++;
      this.play(id, nowMs, 0.92, Math.min(1.45, 0.92 + this.breakCombo * 0.08), 32, pan);
    } else {
      const pool: SfxId[] = ['ceramic_break_0', 'ceramic_break_1', 'ceramic_break_2', 'ceramic_break_3'];
      const id = pool[this.ceramicRoundRobin % pool.length]!;
      this.ceramicRoundRobin++;
      this.play(id, nowMs, 0.94, Math.min(1.65, pitch * 0.92), 28, pan);
    }
  }
}
