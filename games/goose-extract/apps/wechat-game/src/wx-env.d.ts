// Minimal WeChat MiniGame Canvas 2D & WebAudio type ambient definitions under ES2017 lib.
// Intentionally omits all browser DOM globals to keep compilation strictly zero-DOM.

declare const performance: { now(): number } | undefined;
declare const GameGlobal: Record<string, unknown> | undefined;

interface HTMLCanvasElement {
  width: number;
  height: number;
}

type CanvasImageSource = unknown;
type CanvasFillStyle = string | CanvasGradient;
type CanvasStrokeStyle = string | CanvasGradient;

interface CanvasGradient {
  addColorStop(offset: number, color: string): void;
}

interface CanvasRenderingContext2D {
  fillStyle: CanvasFillStyle;
  strokeStyle: CanvasStrokeStyle;
  lineWidth: number;
  lineCap: string;
  lineJoin: string;
  globalAlpha: number;
  font: string;
  textAlign: 'left' | 'right' | 'center' | 'start' | 'end';
  textBaseline: 'top' | 'hanging' | 'middle' | 'alphabetic' | 'ideographic' | 'bottom';
  imageSmoothingEnabled: boolean;
  save(): void;
  restore(): void;
  setTransform(a: number, b: number, c: number, d: number, e: number, f: number): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(
    x: number,
    y: number,
    radius: number,
    startAngle: number,
    endAngle: number,
    counterclockwise?: boolean,
  ): void;
  ellipse?(
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    rotation: number,
    startAngle: number,
    endAngle: number,
  ): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number, maxWidth?: number): void;
  drawImage(image: CanvasImageSource, dx: number, dy: number, dw?: number, dh?: number): void;
  createRadialGradient(
    x0: number,
    y0: number,
    r0: number,
    x1: number,
    y1: number,
    r1: number,
  ): CanvasGradient;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): CanvasGradient;
}

type OscillatorType = 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom';
type BiquadFilterType =
  | 'lowpass'
  | 'highpass'
  | 'bandpass'
  | 'lowshelf'
  | 'highshelf'
  | 'peaking'
  | 'notch'
  | 'allpass';

interface AudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): AudioParam;
  linearRampToValueAtTime(value: number, endTime: number): AudioParam;
  exponentialRampToValueAtTime(value: number, endTime: number): AudioParam;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): AudioParam;
  cancelScheduledValues(cancelTime: number): AudioParam;
}

interface AudioNode {
  connect(destinationNode: AudioNode): AudioNode;
  disconnect(): void;
}

interface GainNode extends AudioNode {
  readonly gain: AudioParam;
}

interface DynamicsCompressorNode extends AudioNode {
  readonly threshold: AudioParam;
  readonly knee: AudioParam;
  readonly ratio: AudioParam;
  readonly attack: AudioParam;
  readonly release: AudioParam;
}

interface BiquadFilterNode extends AudioNode {
  type: BiquadFilterType;
  readonly frequency: AudioParam;
  readonly Q: AudioParam;
  readonly gain: AudioParam;
}

interface StereoPannerNode extends AudioNode {
  readonly pan: AudioParam;
}

interface OscillatorNode extends AudioNode {
  type: OscillatorType;
  readonly frequency: AudioParam;
  readonly detune: AudioParam;
  start(when?: number): void;
  stop(when?: number): void;
}

interface AudioBuffer {
  readonly duration: number;
  readonly length: number;
  readonly sampleRate: number;
  getChannelData(channel: number): Float32Array;
}

interface AudioBufferSourceNode extends AudioNode {
  buffer: AudioBuffer | null;
  readonly playbackRate: AudioParam;
  start(when?: number, offset?: number, duration?: number): void;
  stop(when?: number): void;
}

interface AudioContext {
  readonly state: 'suspended' | 'running' | 'closed';
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: AudioNode;
  resume(): Promise<void>;
  suspend?(): Promise<void>;
  close(): Promise<void>;
  createGain(): GainNode;
  createOscillator(): OscillatorNode;
  createBiquadFilter(): BiquadFilterNode;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): AudioBufferSourceNode;
  createDynamicsCompressor?(): DynamicsCompressorNode;
  createStereoPanner?(): StereoPannerNode;
}
