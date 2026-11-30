/**
 * Pure ES2017 physical-modeling DSP primitives (44.1 kHz, zero DOM / zero AudioContext).
 * Provides RBJ Biquad (static + per-sample sweep), pink/brown noise, damped modal resonators,
 * soft tanh saturation, and baked early spatial reflections.
 */
export const SAMPLE_RATE = 44100;

export class DspRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s = (Math.imul(1664525, this.s) + 1013904223) >>> 0;
    return this.s / 4294967296;
  }
  signed(): number {
    return this.next() * 2 - 1;
  }
}

export function softClip(x: number, drive = 2.0): number {
  const denom = Math.tanh(drive);
  return denom > 0.0001 ? Math.tanh(x * drive) / denom : x;
}

export function createNoiseBuffer(
  length: number,
  color: 'white' | 'pink' | 'brown',
  seed: number,
): Float32Array {
  const rng = new DspRng(seed);
  const out = new Float32Array(length);
  if (color === 'white') {
    for (let i = 0; i < length; i++) out[i] = rng.signed();
    return out;
  }
  if (color === 'pink') {
    // Paul Kellet 3-stage pink noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const w = rng.signed();
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      out[i] = (b0 + b1 + b2 + w * 0.1848) * 0.24;
    }
    return out;
  }
  // Brown noise
  let last = 0;
  for (let i = 0; i < length; i++) {
    last = (last + 0.04 * rng.signed()) / 1.04;
    out[i] = last * 3.5;
  }
  return out;
}

export type FilterMode = 'lp' | 'hp' | 'bp';

/** RBJ Biquad filter with smooth exponential or linear frequency sweep */
export function biquadSweep(
  input: Float32Array,
  mode: FilterMode,
  fStart: number,
  fEnd: number,
  q = 1.0,
  expCurve = true,
): Float32Array {
  const n = input.length;
  const out = new Float32Array(n);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  const nyquist = SAMPLE_RATE * 0.46;
  const fs = Math.max(25, Math.min(nyquist, fStart));
  const fe = Math.max(25, Math.min(nyquist, fEnd));

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a1 = 0;
  let a2 = 0;

  for (let i = 0; i < n; i++) {
    // Recalculate coefficients every 8 samples (0.18ms) for silky smooth sweep & fast startup
    if ((i & 7) === 0) {
      const t = n > 1 ? i / (n - 1) : 0;
      const fc = expCurve ? fs * Math.pow(fe / fs, t) : fs + (fe - fs) * t;
      const w0 = (2 * Math.PI * fc) / SAMPLE_RATE;
      const cosW = Math.cos(w0);
      const alpha = Math.sin(w0) / (2 * Math.max(0.1, q));
      const a0 = 1 + alpha;
      if (mode === 'lp') {
        b0 = ((1 - cosW) * 0.5) / a0;
        b1 = (1 - cosW) / a0;
        b2 = b0;
      } else if (mode === 'hp') {
        b0 = ((1 + cosW) * 0.5) / a0;
        b1 = -(1 + cosW) / a0;
        b2 = b0;
      } else {
        b0 = alpha / a0;
        b1 = 0;
        b2 = -alpha / a0;
      }
      a1 = (-2 * cosW) / a0;
      a2 = (1 - alpha) / a0;
    }

    const x0 = input[i]!;
    const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
    out[i] = y0;
  }
  return out;
}

export interface ModalVoice {
  freq: number;
  amp: number;
  decaySec: number;
  pitchDrop?: number; // e.g. -0.07 drops 7% exponentially
  attackSec?: number;
}

/** Synthesize physical damped modal resonance (ceramic/crystal/wood/bell) */
export function synthModal(durationSec: number, voices: readonly ModalVoice[]): Float32Array {
  const n = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  const out = new Float32Array(n);
  for (let v = 0; v < voices.length; v++) {
    const voice = voices[v]!;
    const attack = Math.max(0.0005, voice.attackSec ?? 0.0015);
    const drop = voice.pitchDrop ?? 0;
    let phase = 0;
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const f = voice.freq * (1 + drop * (1 - Math.exp(-t / Math.max(0.005, voice.decaySec * 0.6))));
      phase += (2 * Math.PI * Math.max(20, f)) / SAMPLE_RATE;
      const att = t < attack ? t / attack : 1;
      const env = att * Math.exp(-t / Math.max(0.002, voice.decaySec));
      out[i]! += Math.sin(phase) * env * voice.amp;
    }
  }
  return out;
}

export function mixInto(target: Float32Array, src: Float32Array, offsetSec = 0, gain = 1.0): void {
  const start = Math.max(0, Math.floor(offsetSec * SAMPLE_RATE));
  const end = Math.min(target.length, start + src.length);
  for (let i = start; i < end; i++) {
    target[i]! += src[i - start]! * gain;
  }
}

/** Add baked 4-tap early spatial reflections (warm low-passed air around every floating-island sound!) */
export function addEarlyReflections(buf: Float32Array, wet = 0.28): Float32Array {
  const tailSamples = Math.floor(0.055 * SAMPLE_RATE);
  const out = new Float32Array(buf.length + tailSamples);
  for (let i = 0; i < buf.length; i++) out[i] = buf[i]!;

  const lp = biquadSweep(buf, 'lp', 3400, 2800, 0.75);
  const taps: Array<[number, number]> = [
    [0.0085, 0.26 * wet],
    [0.0162, 0.18 * wet],
    [0.0274, 0.12 * wet],
    [0.0418, 0.07 * wet],
  ];
  for (let k = 0; k < taps.length; k++) {
    const [delay, g] = taps[k]!;
    mixInto(out, lp, delay, g);
  }
  return out;
}

export function normalizeAndSaturate(buf: Float32Array, drive = 1.4, peakTarget = 0.88): Float32Array {
  let maxAbs = 0.0001;
  for (let i = 0; i < buf.length; i++) {
    const v = Math.abs(buf[i]!);
    if (v > maxAbs) maxAbs = v;
  }
  const scale = maxAbs > 1 ? 1 / maxAbs : 1;
  let postPeak = 0.0001;
  for (let i = 0; i < buf.length; i++) {
    buf[i] = softClip(buf[i]! * scale, drive);
    const a = Math.abs(buf[i]!);
    if (a > postPeak) postPeak = a;
  }
  const finalGain = Math.min(1.6, peakTarget / postPeak);
  for (let i = 0; i < buf.length; i++) buf[i]! *= finalGain;
  return buf;
}
