import {
  addEarlyReflections,
  biquadSweep,
  createNoiseBuffer,
  DspRng,
  mixInto,
  normalizeAndSaturate,
  SAMPLE_RATE,
  softClip,
  synthModal,
} from './dsp.ts';

export { SAMPLE_RATE } from './dsp.ts';

export type SfxId =
  | 'ceramic_break_0'
  | 'ceramic_break_1'
  | 'ceramic_break_2'
  | 'ceramic_break_3'
  | 'stone_break_0'
  | 'stone_break_1'
  | 'pistol_shot_0'
  | 'pistol_shot_1'
  | 'pistol_shot_2'
  | 'pistol_overcharge'
  | 'sword_slash'
  | 'dash_whoosh'
  | 'charge_ready'
  | 'heavy_blast'
  | 'parry_chime'
  | 'grenade_boom'
  | 'enemy_hit'
  | 'wall_slam'
  | 'abyss_fall'
  | 'abyss_firework'
  | 'player_hit'
  | 'lightning_zap'
  | 'black_hole_pull'
  | 'boss_slam'
  | 'boss_warning'
  | 'upgrade_pick'
  | 'portal_warp'
  | 'victory_fanfare'
  | 'defeat_toll'
  | 'aurora_ambience_bed';

function makeCeramicBreak(baseFreq: number, seed: number): Float32Array {
  const rng = new DspRng(seed);
  const totalSec = 0.3;
  const out = new Float32Array(Math.floor(totalSec * SAMPLE_RATE));

  // Layer 1: Crisp glazed ceramic snap transient (0-12ms)
  const snapLen = Math.floor(0.016 * SAMPLE_RATE);
  const snapNoise = createNoiseBuffer(snapLen, 'white', seed + 1);
  for (let i = 0; i < snapLen; i++) {
    snapNoise[i]! *= Math.exp(-i / (0.004 * SAMPLE_RATE));
  }
  const snap = biquadSweep(snapNoise, 'bp', 3600, 3200, 2.2);
  mixInto(out, snap, 0, 0.95);

  // Layer 2: Hollow porcelain & terracotta non-integer modal body (0-75ms)
  const body = synthModal(0.09, [
    { freq: baseFreq, amp: 0.55, decaySec: 0.024, pitchDrop: -0.06 },
    { freq: baseFreq * 2.38, amp: 0.36, decaySec: 0.013, pitchDrop: -0.04 },
    { freq: baseFreq * 4.18, amp: 0.22, decaySec: 0.006 },
  ]);
  mixInto(out, body, 0, 0.85);

  // Layer 3: 7 micro-scattered ceramic/LEGO shards clattering on stone (30-265ms) — pure ASMR!
  const delays = [0.032, 0.056, 0.078, 0.106, 0.142, 0.184, 0.228];
  for (let k = 0; k < delays.length; k++) {
    const t0 = delays[k]! + (rng.next() - 0.5) * 0.01;
    const shardFreq = 1280 + k * 270 + rng.next() * 240;
    const shardAmp = 0.38 * Math.pow(0.76, k);
    const clack = synthModal(0.028, [
      { freq: shardFreq, amp: shardAmp, decaySec: 0.0065 },
      { freq: shardFreq * 2.15, amp: shardAmp * 0.5, decaySec: 0.0035 },
    ]);
    mixInto(out, clack, t0, 1.0);
    // Double bounce on primary shards
    if (k < 2) {
      const bounce = synthModal(0.02, [{ freq: shardFreq * 1.13, amp: shardAmp * 0.44, decaySec: 0.0045 }]);
      mixInto(out, bounce, t0 + 0.026, 1.0);
    }
  }

  // Layer 4: Delicate aurora pentatonic shimmer reward glint (6% blend)
  const glint = synthModal(0.09, [{ freq: 2349.3, amp: 0.08, decaySec: 0.032, attackSec: 0.003 }]);
  mixInto(out, glint, 0.005, 1.0);

  return normalizeAndSaturate(addEarlyReflections(out, 0.26), 1.65, 0.88);
}

function makeStoneBreak(seed: number): Float32Array {
  const rng = new DspRng(seed);
  const out = new Float32Array(Math.floor(0.35 * SAMPLE_RATE));

  // Layer 1: Sub-thump stone weight (140Hz -> 46Hz)
  const thumpLen = Math.floor(0.11 * SAMPLE_RATE);
  const thump = new Float32Array(thumpLen);
  let phase = 0;
  for (let i = 0; i < thumpLen; i++) {
    const t = i / SAMPLE_RATE;
    const f = 46 + 94 * Math.exp(-t / 0.025);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    thump[i] = softClip(Math.sin(phase) * Math.exp(-t / 0.035), 2.5);
  }
  mixInto(out, thump, 0, 0.72);

  // Layer 2: Filtered pink-noise stone fracture body + crisp grit
  const gritLen = Math.floor(0.13 * SAMPLE_RATE);
  const rawPink = createNoiseBuffer(gritLen, 'pink', seed + 5);
  for (let i = 0; i < gritLen; i++) rawPink[i]! *= Math.exp(-i / (0.038 * SAMPLE_RATE));
  const midRock = biquadSweep(rawPink, 'bp', 640, 480, 1.5);
  const hiGrit = biquadSweep(rawPink, 'hp', 2600, 2200, 0.9);
  mixInto(out, midRock, 0, 0.95);
  mixInto(out, hiGrit, 0, 0.32);

  // Layer 3: 7 rolling travertine pebble tumbles
  const delays = [0.044, 0.074, 0.098, 0.132, 0.172, 0.216, 0.268];
  for (let k = 0; k < delays.length; k++) {
    const pLen = Math.floor(0.03 * SAMPLE_RATE);
    const pn = createNoiseBuffer(pLen, 'pink', seed + 20 + k);
    for (let i = 0; i < pLen; i++) pn[i]! *= Math.exp(-i / (0.008 * SAMPLE_RATE));
    const pebble = biquadSweep(pn, 'bp', 820 + k * 155, 760 + k * 140, 2.5);
    mixInto(out, pebble, delays[k]! + (rng.next() - 0.5) * 0.012, 0.58 * Math.pow(0.8, k));
  }

  return normalizeAndSaturate(addEarlyReflections(out, 0.3), 1.85, 0.9);
}

function makePistolShot(overcharge: boolean, seed: number): Float32Array {
  const dur = overcharge ? 0.16 : 0.115;
  const out = new Float32Array(Math.floor(dur * SAMPLE_RATE));

  // Layer 1: Crisp mechanical trigger transient (4.4 kHz click)
  const clkLen = Math.floor(0.009 * SAMPLE_RATE);
  const clk = createNoiseBuffer(clkLen, 'white', seed + 3);
  for (let i = 0; i < clkLen; i++) clk[i]! *= Math.exp(-i / (0.0022 * SAMPLE_RATE));
  mixInto(out, biquadSweep(clk, 'bp', 4400, 3800, 1.8), 0, 0.78);

  // Layer 2: Solid chest punch (275Hz -> 62Hz fast dive + soft saturation)
  const punchLen = Math.floor((overcharge ? 0.075 : 0.05) * SAMPLE_RATE);
  const punch = new Float32Array(punchLen);
  let phase = 0;
  for (let i = 0; i < punchLen; i++) {
    const t = i / SAMPLE_RATE;
    const f = (overcharge ? 52 : 64) + 215 * Math.exp(-t / 0.011);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    punch[i] = softClip(Math.sin(phase) * Math.exp(-t / (overcharge ? 0.022 : 0.014)), 2.8);
  }
  mixInto(out, punch, 0, overcharge ? 0.9 : 0.72);

  // Layer 3: Filtered spark plasma air tail (LP 7200Hz -> 850Hz)
  const tailLen = Math.floor(0.085 * SAMPLE_RATE);
  const tailRaw = createNoiseBuffer(tailLen, 'pink', seed + 9);
  for (let i = 0; i < tailLen; i++) tailRaw[i]! *= Math.exp(-i / (0.025 * SAMPLE_RATE));
  mixInto(out, biquadSweep(tailRaw, 'lp', 7200, 850, 1.1), 0.003, 0.45);

  if (overcharge) {
    const chime = synthModal(0.13, [
      { freq: 1174.7, amp: 0.25, decaySec: 0.045 },
      { freq: 1760, amp: 0.16, decaySec: 0.032 },
    ]);
    mixInto(out, chime, 0.004, 1.0);
  }

  return normalizeAndSaturate(biquadSweep(out, 'hp', 55, 55, 0.7), 1.5, overcharge ? 0.92 : 0.8);
}

function makeSwordSlash(): Float32Array {
  const out = new Float32Array(Math.floor(0.2 * SAMPLE_RATE));
  // Layer 1: Bell-shaped swept air whoosh (420Hz -> 2900Hz -> 680Hz)
  const n = Math.floor(0.155 * SAMPLE_RATE);
  const air = createNoiseBuffer(n, 'pink', 701);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = t < 0.022 ? t / 0.022 : Math.exp(-(t - 0.022) / 0.048);
    air[i]! *= env;
  }
  const firstHalf = biquadSweep(air.subarray(0, Math.floor(n * 0.42)), 'bp', 460, 2900, 2.3);
  const secondHalf = biquadSweep(air.subarray(Math.floor(n * 0.42)), 'bp', 2900, 680, 2.3);
  mixInto(out, firstHalf, 0, 0.85);
  mixInto(out, secondHalf, (Math.floor(n * 0.42)) / SAMPLE_RATE, 0.85);

  // Layer 2: Crystalline blade edge hum (detuned pair)
  const crystal = synthModal(0.16, [
    { freq: 1760, amp: 0.24, decaySec: 0.05, attackSec: 0.014 },
    { freq: 1773, amp: 0.2, decaySec: 0.048, attackSec: 0.014 },
    { freq: 3136, amp: 0.12, decaySec: 0.024, attackSec: 0.012 },
  ]);
  mixInto(out, crystal, 0.008, 0.8);

  return normalizeAndSaturate(addEarlyReflections(out, 0.24), 1.3, 0.84);
}

function makeHeavyBlast(): Float32Array {
  const out = new Float32Array(Math.floor(0.36 * SAMPLE_RATE));
  // Sub-bass impact core (130Hz -> 38Hz)
  const subLen = Math.floor(0.22 * SAMPLE_RATE);
  const sub = new Float32Array(subLen);
  let phase = 0;
  for (let i = 0; i < subLen; i++) {
    const t = i / SAMPLE_RATE;
    const f = 38 + 92 * Math.exp(-t / 0.032);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    sub[i] = softClip(Math.sin(phase) * Math.exp(-t / 0.068), 3.1);
  }
  mixInto(out, sub, 0, 0.9);

  // Air shockwave push (LP 5000Hz -> 220Hz)
  const n = Math.floor(0.3 * SAMPLE_RATE);
  const wave = createNoiseBuffer(n, 'pink', 811);
  for (let i = 0; i < n; i++) wave[i]! *= Math.exp(-i / (0.09 * SAMPLE_RATE));
  mixInto(out, biquadSweep(wave, 'lp', 5000, 220, 1.3), 0.006, 0.85);

  // Aurora fifth resonance
  const res = synthModal(0.28, [
    { freq: 587.33, amp: 0.28, decaySec: 0.095, attackSec: 0.008 },
    { freq: 880, amp: 0.22, decaySec: 0.075, attackSec: 0.012 },
  ]);
  mixInto(out, res, 0.01, 0.7);

  return normalizeAndSaturate(addEarlyReflections(out, 0.34), 1.8, 0.92);
}

function makeParryChime(): Float32Array {
  const out = new Float32Array(Math.floor(0.58 * SAMPLE_RATE));
  // Layer 1: Instant steel-crystal block impact click
  const clk = createNoiseBuffer(Math.floor(0.012 * SAMPLE_RATE), 'white', 901);
  for (let i = 0; i < clk.length; i++) clk[i]! *= Math.exp(-i / (0.0025 * SAMPLE_RATE));
  mixInto(out, biquadSweep(clk, 'bp', 6200, 5600, 2.0), 0, 0.65);

  // Layer 2: Physical crystal bell (inharmonic ratios [1.0, 2.756, 5.404] + ±3.5 cents shimmer!)
  const d6 = 1174.66;
  const bell = synthModal(0.52, [
    { freq: d6, amp: 0.42, decaySec: 0.19, attackSec: 0.001 },
    { freq: d6 * 1.002, amp: 0.34, decaySec: 0.18, attackSec: 0.001 },
    { freq: d6 * 2.756, amp: 0.22, decaySec: 0.075, attackSec: 0.001 },
    { freq: d6 * 5.404, amp: 0.11, decaySec: 0.025, attackSec: 0.001 },
  ]);
  mixInto(out, bell, 0, 0.92);

  // Layer 3: Staggered Dmaj9 aurora overtone sparkle
  const over1 = synthModal(0.34, [{ freq: 1760, amp: 0.24, decaySec: 0.14, attackSec: 0.008 }]);
  const over2 = synthModal(0.32, [{ freq: 2959.96, amp: 0.15, decaySec: 0.12, attackSec: 0.01 }]);
  mixInto(out, over1, 0.032, 0.85);
  mixInto(out, over2, 0.072, 0.75);

  return normalizeAndSaturate(addEarlyReflections(out, 0.45), 1.25, 0.92);
}

function makeGrenadeBoom(): Float32Array {
  const out = new Float32Array(Math.floor(0.52 * SAMPLE_RATE));
  // 0-14ms crackle peak
  const cr = createNoiseBuffer(Math.floor(0.022 * SAMPLE_RATE), 'white', 1001);
  for (let i = 0; i < cr.length; i++) cr[i]! *= Math.exp(-i / (0.005 * SAMPLE_RATE));
  mixInto(out, biquadSweep(cr, 'hp', 1800, 1400, 0.9), 0, 0.7);

  // 0-340ms deep sub-boom (105Hz -> 32Hz)
  const subLen = Math.floor(0.34 * SAMPLE_RATE);
  const sub = new Float32Array(subLen);
  let phase = 0;
  for (let i = 0; i < subLen; i++) {
    const t = i / SAMPLE_RATE;
    const f = 32 + 73 * Math.exp(-t / 0.042);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    sub[i] = softClip(Math.sin(phase) * Math.exp(-t / 0.1), 3.4);
  }
  mixInto(out, sub, 0, 0.95);

  // Rolling brown/pink shockwave closing LP 5800Hz -> 130Hz
  const n = Math.floor(0.46 * SAMPLE_RATE);
  const bNoise = createNoiseBuffer(n, 'brown', 1005);
  const pNoise = createNoiseBuffer(n, 'pink', 1009);
  const mixNoise = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const flutter = 0.82 + 0.18 * Math.sin(t * 28 * Math.PI * 2);
    mixNoise[i] = (bNoise[i]! * 0.55 + pNoise[i]! * 0.45) * Math.exp(-t / 0.14) * flutter;
  }
  mixInto(out, biquadSweep(mixNoise, 'lp', 5800, 130, 1.15), 0.01, 0.9);

  // Secondary distant stone/ceramic debris patter
  const delays = [0.09, 0.145, 0.21, 0.285, 0.36];
  for (let k = 0; k < delays.length; k++) {
    const d = synthModal(0.025, [{ freq: 920 + k * 210, amp: 0.22 * Math.pow(0.78, k), decaySec: 0.007 }]);
    mixInto(out, d, delays[k]!, 0.75);
  }

  return normalizeAndSaturate(addEarlyReflections(out, 0.38), 2.1, 0.95);
}

function makeEnemyHit(): Float32Array {
  const out = new Float32Array(Math.floor(0.08 * SAMPLE_RATE));
  // Meaty thud + 5ms crisp hitmarker tick
  const thud = synthModal(0.045, [{ freq: 165, amp: 0.65, decaySec: 0.015, pitchDrop: -0.52 }]);
  const tick = synthModal(0.014, [{ freq: 2650, amp: 0.34, decaySec: 0.0035 }]);
  mixInto(out, thud, 0, 0.9);
  mixInto(out, tick, 0, 0.85);
  return normalizeAndSaturate(out, 1.7, 0.82);
}

function makeWallSlam(): Float32Array {
  const out = new Float32Array(Math.floor(0.18 * SAMPLE_RATE));
  const slam = synthModal(0.14, [
    { freq: 145, amp: 0.85, decaySec: 0.042, pitchDrop: -0.62 },
    { freq: 520, amp: 0.38, decaySec: 0.018 },
  ]);
  const crunch = createNoiseBuffer(Math.floor(0.08 * SAMPLE_RATE), 'pink', 1102);
  for (let i = 0; i < crunch.length; i++) crunch[i]! *= Math.exp(-i / (0.02 * SAMPLE_RATE));
  mixInto(out, slam, 0, 0.9);
  mixInto(out, biquadSweep(crunch, 'bp', 950, 420, 1.4), 0, 0.72);
  return normalizeAndSaturate(addEarlyReflections(out, 0.25), 2.0, 0.9);
}

function makeAbyssFall(): Float32Array {
  // Ethereal Doppler wind descent (replaces goofy cartoon whistle!)
  const n = Math.floor(0.44 * SAMPLE_RATE);
  const out = new Float32Array(n);
  const wind = createNoiseBuffer(n, 'pink', 1201);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const env = Math.sin(Math.min(1, t / 0.08) * Math.PI * 0.5) * Math.exp(-t / 0.22);
    wind[i]! *= env;
  }
  mixInto(out, biquadSweep(wind, 'bp', 1480, 220, 3.2), 0, 0.88);
  const whisper = synthModal(0.38, [{ freq: 520, amp: 0.15, decaySec: 0.18, pitchDrop: -0.62, attackSec: 0.03 }]);
  mixInto(out, biquadSweep(whisper, 'lp', 780, 340, 0.8), 0, 0.65);
  return normalizeAndSaturate(addEarlyReflections(out, 0.35), 1.2, 0.76);
}

function makeAbyssFirework(): Float32Array {
  const out = new Float32Array(Math.floor(0.46 * SAMPLE_RATE));
  // Soft cosmic bloom pop
  const pop = synthModal(0.07, [{ freq: 210, amp: 0.45, decaySec: 0.022, pitchDrop: -0.55 }]);
  mixInto(out, pop, 0, 0.75);
  // 5-note D-major high pentatonic stardust wind-chime cascade!
  const notes = [1174.66, 1479.98, 1760.0, 1975.53, 2349.32];
  const times = [0.024, 0.06, 0.102, 0.148, 0.204];
  for (let i = 0; i < notes.length; i++) {
    const chime = synthModal(0.24, [
      { freq: notes[i]!, amp: 0.34 * Math.pow(0.92, i), decaySec: 0.095, attackSec: 0.002 },
      { freq: notes[i]! * 2.004, amp: 0.14 * Math.pow(0.9, i), decaySec: 0.055, attackSec: 0.002 },
    ]);
    mixInto(out, chime, times[i]!, 0.9);
  }
  return normalizeAndSaturate(addEarlyReflections(out, 0.42), 1.2, 0.88);
}

function makeDashWhoosh(): Float32Array {
  const n = Math.floor(0.11 * SAMPLE_RATE);
  const raw = createNoiseBuffer(n, 'pink', 1301);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    raw[i]! *= (t < 0.015 ? t / 0.015 : Math.exp(-(t - 0.015) / 0.032));
  }
  const out = biquadSweep(raw, 'bp', 580, 2300, 2.1);
  return normalizeAndSaturate(out, 1.3, 0.72);
}

function makeChargeReady(): Float32Array {
  const out = new Float32Array(Math.floor(0.22 * SAMPLE_RATE));
  mixInto(out, synthModal(0.18, [{ freq: 1479.98, amp: 0.35, decaySec: 0.07, attackSec: 0.002 }]), 0, 0.9);
  mixInto(out, synthModal(0.18, [{ freq: 1760.0, amp: 0.38, decaySec: 0.085, attackSec: 0.002 }]), 0.028, 0.9);
  return normalizeAndSaturate(addEarlyReflections(out, 0.3), 1.1, 0.75);
}

function makePlayerHit(): Float32Array {
  const out = new Float32Array(Math.floor(0.16 * SAMPLE_RATE));
  const thud = synthModal(0.14, [
    { freq: 120, amp: 0.78, decaySec: 0.045, pitchDrop: -0.6 },
    { freq: 340, amp: 0.25, decaySec: 0.025, pitchDrop: -0.3 },
  ]);
  mixInto(out, thud, 0, 0.9);
  return normalizeAndSaturate(biquadSweep(out, 'lp', 950, 420, 0.8), 1.8, 0.82);
}

function makeAuroraAmbienceBed(): Float32Array {
  // 4.0s seamless loopable celestial breeze + warm Dmaj9 nebula pad (-22 dBFS subtle glue)
  const dur = 4.0;
  const n = Math.floor(dur * SAMPLE_RATE);
  const out = new Float32Array(n);

  // Periodic breathing cosmic wind
  const raw = createNoiseBuffer(n, 'pink', 1501);
  const wind = biquadSweep(raw, 'lp', 340, 380, 0.75);
  // Ensure seamless loop fade cross-blend on edges
  const fade = Math.floor(0.2 * SAMPLE_RATE);
  for (let i = 0; i < fade; i++) {
    const t = i / fade;
    const endIdx = n - fade + i;
    const blended = wind[i]! * t + wind[endIdx]! * (1 - t);
    wind[i] = blended;
    wind[endIdx] = blended;
  }

  // Integer-cycle harmonic Dmaj9 pad so phase aligns 100% cleanly at t=0 and t=4.0s!
  const targetFreqs = [146.75, 220.0, 329.75, 370.0]; // Exact multiples of 0.25Hz for 4.0s seamless loop
  const amps = [0.24, 0.2, 0.14, 0.11];
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const breeze = 0.72 + 0.28 * Math.sin((t / dur) * Math.PI * 2);
    let pad = 0;
    for (let v = 0; v < targetFreqs.length; v++) {
      const swell = 0.65 + 0.35 * Math.sin((t / dur) * Math.PI * 2 * (v % 2 === 0 ? 1 : 2) + v * 1.4);
      pad += Math.sin(2 * Math.PI * targetFreqs[v]! * t) * amps[v]! * swell;
    }
    out[i] = (wind[i]! * 0.28 * breeze + pad * 0.36) * 0.16;
  }
  return biquadSweep(out, 'lp', 680, 680, 0.7);
}

function makeLightningZap(): Float32Array {
  const n = Math.floor(0.14 * SAMPLE_RATE);
  const raw = createNoiseBuffer(n, 'white', 1701);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const stutter = Math.sin(t * 240) > -0.2 ? 1 : 0.25;
    raw[i]! *= Math.exp(-t / 0.042) * stutter;
  }
  const crack = biquadSweep(raw, 'bp', 5200, 1900, 2.8);
  const buzz = synthModal(0.11, [
    { freq: 880, amp: 0.35, decaySec: 0.025, pitchDrop: -0.4 },
    { freq: 2450, amp: 0.28, decaySec: 0.018 },
  ]);
  mixInto(crack, buzz, 0, 0.72);
  return normalizeAndSaturate(crack, 2.2, 0.85);
}

function makeBlackHolePull(): Float32Array {
  const n = Math.floor(0.68 * SAMPLE_RATE);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const f = 54 + 62 * (t / 0.68);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    const env = Math.sin((t / 0.68) * Math.PI);
    out[i] = Math.sin(phase) * env * 0.65 + Math.sin(phase * 2.02) * env * 0.22;
  }
  const wind = createNoiseBuffer(n, 'pink', 1801);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    wind[i]! *= Math.sin((t / 0.68) * Math.PI);
  }
  mixInto(out, biquadSweep(wind, 'bp', 280, 920, 2.6), 0, 0.52);
  return normalizeAndSaturate(out, 1.4, 0.8);
}

function makeBossSlam(): Float32Array {
  const n = Math.floor(0.45 * SAMPLE_RATE);
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    const f = 34 + 115 * Math.exp(-t / 0.04);
    phase += (2 * Math.PI * f) / SAMPLE_RATE;
    out[i] = softClip(Math.sin(phase) * Math.exp(-t / 0.14), 2.8) * 0.92;
  }
  const rumble = createNoiseBuffer(n, 'brown', 1901);
  for (let i = 0; i < n; i++) {
    rumble[i]! *= Math.exp(-i / (0.14 * SAMPLE_RATE));
  }
  mixInto(out, biquadSweep(rumble, 'lp', 650, 140, 1.0), 0, 0.85);
  return normalizeAndSaturate(addEarlyReflections(out, 0.3), 1.9, 0.94);
}

function makeBossWarning(): Float32Array {
  const out = new Float32Array(Math.floor(0.28 * SAMPLE_RATE));
  const chime = synthModal(0.25, [
    { freq: 660, amp: 0.48, decaySec: 0.09, attackSec: 0.005 },
    { freq: 990, amp: 0.36, decaySec: 0.075, attackSec: 0.005 },
    { freq: 1320, amp: 0.25, decaySec: 0.06, attackSec: 0.005 },
  ]);
  mixInto(out, chime, 0, 0.9);
  return normalizeAndSaturate(addEarlyReflections(out, 0.32), 1.3, 0.82);
}

function makeUpgradePick(): Float32Array {
  const out = new Float32Array(Math.floor(0.48 * SAMPLE_RATE));
  const notes = [587.33, 880.0, 1174.66, 1479.98]; // Warm D-major shimmer arpeggio
  const times = [0, 0.048, 0.098, 0.15];
  for (let i = 0; i < notes.length; i++) {
    const tone = synthModal(0.32, [
      { freq: notes[i]!, amp: 0.38, decaySec: 0.12, attackSec: 0.004 },
      { freq: notes[i]! * 2.0, amp: 0.15, decaySec: 0.07, attackSec: 0.004 },
    ]);
    mixInto(out, tone, times[i]!, 0.92);
  }
  return normalizeAndSaturate(addEarlyReflections(out, 0.42), 1.15, 0.88);
}

function makePortalWarp(): Float32Array {
  const n = Math.floor(0.42 * SAMPLE_RATE);
  const raw = createNoiseBuffer(n, 'pink', 2101);
  for (let i = 0; i < n; i++) {
    const t = i / SAMPLE_RATE;
    raw[i]! *= Math.sin((t / 0.42) * Math.PI);
  }
  const out = biquadSweep(raw, 'bp', 340, 2600, 2.5);
  const shimmer = synthModal(0.36, [
    { freq: 740, amp: 0.35, decaySec: 0.14, pitchDrop: 0.45, attackSec: 0.02 },
    { freq: 1110, amp: 0.26, decaySec: 0.12, pitchDrop: 0.45, attackSec: 0.02 },
  ]);
  mixInto(out, shimmer, 0.02, 0.85);
  return normalizeAndSaturate(addEarlyReflections(out, 0.38), 1.2, 0.86);
}

function makeVictoryFanfare(): Float32Array {
  const out = new Float32Array(Math.floor(0.85 * SAMPLE_RATE));
  const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98];
  const times = [0, 0.09, 0.18, 0.28, 0.42];
  for (let i = 0; i < notes.length; i++) {
    const tone = synthModal(0.42, [
      { freq: notes[i]!, amp: 0.42, decaySec: 0.18, attackSec: 0.005 },
      { freq: notes[i]! * 1.5, amp: 0.16, decaySec: 0.1, attackSec: 0.005 },
    ]);
    mixInto(out, tone, times[i]!, 0.95);
  }
  return normalizeAndSaturate(addEarlyReflections(out, 0.48), 1.15, 0.9);
}

function makeDefeatToll(): Float32Array {
  const out = new Float32Array(Math.floor(0.75 * SAMPLE_RATE));
  const gong = synthModal(0.7, [
    { freq: 164.81, amp: 0.58, decaySec: 0.32, pitchDrop: -0.05, attackSec: 0.008 },
    { freq: 246.94, amp: 0.32, decaySec: 0.22, pitchDrop: -0.04, attackSec: 0.008 },
    { freq: 392.0, amp: 0.16, decaySec: 0.12, attackSec: 0.008 },
  ]);
  mixInto(out, gong, 0, 0.9);
  return normalizeAndSaturate(addEarlyReflections(out, 0.42), 1.3, 0.86);
}

export function bakeSfxBank(): Record<SfxId, Float32Array> {
  return {
    ceramic_break_0: makeCeramicBreak(440, 101),
    ceramic_break_1: makeCeramicBreak(493.88, 202),
    ceramic_break_2: makeCeramicBreak(554.37, 303),
    ceramic_break_3: makeCeramicBreak(622.25, 404),
    stone_break_0: makeStoneBreak(505),
    stone_break_1: makeStoneBreak(606),
    pistol_shot_0: makePistolShot(false, 701),
    pistol_shot_1: makePistolShot(false, 709),
    pistol_shot_2: makePistolShot(false, 719),
    pistol_overcharge: makePistolShot(true, 733),
    sword_slash: makeSwordSlash(),
    dash_whoosh: makeDashWhoosh(),
    charge_ready: makeChargeReady(),
    heavy_blast: makeHeavyBlast(),
    parry_chime: makeParryChime(),
    grenade_boom: makeGrenadeBoom(),
    enemy_hit: makeEnemyHit(),
    wall_slam: makeWallSlam(),
    abyss_fall: makeAbyssFall(),
    abyss_firework: makeAbyssFirework(),
    player_hit: makePlayerHit(),
    lightning_zap: makeLightningZap(),
    black_hole_pull: makeBlackHolePull(),
    boss_slam: makeBossSlam(),
    boss_warning: makeBossWarning(),
    upgrade_pick: makeUpgradePick(),
    portal_warp: makePortalWarp(),
    victory_fanfare: makeVictoryFanfare(),
    defeat_toll: makeDefeatToll(),
    aurora_ambience_bed: makeAuroraAmbienceBed(),
  };
}

/** 44-byte mono 16-bit WAV encoder (with optional downsampling for mini-game cache budget) */
export function encodeWavPcm16(
  samples: Float32Array,
  sourceRate = SAMPLE_RATE,
  targetRate = 24000,
): Uint8Array {
  const ratio = sourceRate / targetRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  const dataBytes = outLen * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (offset: number, str: string): void => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);
  for (let i = 0; i < outLen; i++) {
    const idx = Math.min(samples.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, samples[idx]!));
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Uint8Array(buf);
}
