import {
  CanvasTexture,
  ClampToEdgeWrapping,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { GroundSurface, ItemKind, MapDef, MapId, WeaponId, WeaponModId } from '@goose-extract/core';

/**
 * Shared Warm Dusk Miniature Palette (unified across 3D scene textures & 2D 24x24 item icons).
 * Low-frequency, cohesive warm-sun / cool-indigo shadow harmony.
 */
export const PALETTE = {
  outline: '#221D21',
  highlight: '#FFF4DA',
  grassBase: '#546A39',
  grassDark: '#475B30',
  grassLight: '#627944',
  asphaltBase: '#6C675E',
  asphaltDark: '#615C54',
  asphaltLight: '#777268',
  asphaltLine: '#BEB6A4',
  dirtBase: '#9A7C55',
  dirtDark: '#8B6E49',
  dirtLight: '#A8895F',
  indoorBase: '#7E827D',
  indoorDark: '#757974',
  indoorLine: '#6D716C',
  containerYellow: '#DDA338',
  containerYellowHi: '#EEBE59',
  containerYellowLo: '#B37D23',
  containerRust: '#A24B36',
  containerRustHi: '#BD6248',
  containerRustLo: '#773324',
  busTeal: '#358480',
  busTealHi: '#4BA09B',
  busTealLo: '#245F5D',
  busCream: '#DCD4C2',
  busWindow: '#1C242E',
  busWindowGlint: '#78B5C2',
  concrete: '#8F8D86',
  concreteHi: '#A8A59C',
  concreteLo: '#706E68',
  brickA: '#9D5341',
  brickB: '#8A4636',
  brickMortar: '#B4A796',
  roofDark: '#4B5259',
  roofLine: '#3B4148',
  sandbag: '#A3865D',
  sandbagLo: '#7D6443',
  sandbagHi: '#BC9F75',
  cargoOrange: '#C9703C',
  cargoOrangeLo: '#9E5128',
  cargoStrap: '#EDE5D3',
  pineLight: '#6F9944',
  pineMid: '#4E7435',
  pineDark: '#335224',
  darkMetal: '#343C46',
  darkMetalHi: '#525E6C',
  darkMetalLo: '#20262D',
  woodLight: '#B07F4B',
  woodMid: '#8F6237',
  woodDark: '#664324',
  toolboxRed: '#BE3F35',
  toolboxRedHi: '#DF5D4F',
  toolboxWhite: '#E6DFD1',
  milGreen: '#556B45',
  milGreenLo: '#3B4C30',
  milYellow: '#DEB54B',
  safeGray: '#49525C',
  safeGrayLo: '#30373F',
  safeSilver: '#BCC5CE',
  gooseWhite: '#F3EFE4',
  gooseShade: '#D7D0C0',
  gooseBeak: '#E86E2E',
  gooseBeakLo: '#BE4E1B',
  helmetGreen: '#465F3E',
  helmetGreenHi: '#627E56',
  packGreen: '#4E5D3D',
  packStrap: '#6D4B30',
  guardBlue: '#4C6B8A',
  guardNavy: '#293B52',
  guardGold: '#E8BE4A',
  dogTan: '#C7924F',
  dogSpot: '#7A4E2D',
  dogScarf: '#D13B32',
  gunMetal: '#3E454E',
  gunWood: '#875432',
} as const;

export interface OffscreenCanvasLike {
  width: number;
  height: number;
  getContext(contextId: '2d'): CanvasRenderingContext2D | null;
  toDataURL?(type?: string): string;
}

export type OffscreenCanvasFactory = (width: number, height: number) => OffscreenCanvasLike;

export type UiIconKind = WeaponId | WeaponModId | 'bag_icon';

export const ALL_UI_ICON_KINDS: readonly UiIconKind[] = [
  'short_rifle',
  'pump_shotgun',
  'smg',
  'dmr',
  'optic',
  'ext_mag',
  'silencer',
  'bag_icon',
];

export interface PixelTextureBank {
  containerYellow: CanvasTexture;
  containerRust: CanvasTexture;
  busBody: CanvasTexture;
  concreteWall: CanvasTexture;
  brickWall: CanvasTexture;
  roofFelt: CanvasTexture;
  sandbag: CanvasTexture;
  cargoBox: CanvasTexture;
  pineFoliage: CanvasTexture;
  darkMetal: CanvasTexture;
  ironDoor: CanvasTexture;
  chainFence: CanvasTexture;
  fuelCanopy: CanvasTexture;
  containerAtlas: CanvasTexture;
  containerNeutral: CanvasTexture;
  staticWorldAtlas: CanvasTexture;
  charPalette: CanvasTexture;
  grassBlade: CanvasTexture;
  contactShadow: CanvasTexture;
  forestFloor: CanvasTexture;
  harborWater: CanvasTexture;
  desertSand: CanvasTexture;
  snowFloor: CanvasTexture;
  aimGuideBeam: CanvasTexture;
  lockReticle: CanvasTexture;
  bulletHole: CanvasTexture;
  smokePuff: CanvasTexture;
  extractGlow: CanvasTexture;
  mirrorGlass: CanvasTexture;
  dispose: () => void;
}

/** Deterministic integer hash in [0, 1) — zero Math.random */
function hash2(x: number, y: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Smooth 2D value noise for gentle low-frequency ground variation (anti-flicker) */
function valueNoise2D(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

let defaultCanvasFactory: OffscreenCanvasFactory | null = null;

/**
 * Registers the host's 2D offscreen canvas factory (called automatically by GooseRenderer
 * when a host RenderPlatformAdapter is supplied, keeping shared packages 100% DOM-free).
 */
export function setDefaultCanvasFactory(factory: OffscreenCanvasFactory | null): void {
  defaultCanvasFactory = factory;
}

/**
 * Minimal pure-JS software PixelCanvas fallback for zero-config Node / headless environments
 * when neither an explicit factory nor global OffscreenCanvas is available.
 */
export function createSoftwarePixelCanvas(w: number, h: number): OffscreenCanvasLike {
  let width = Math.max(1, Math.floor(w));
  let height = Math.max(1, Math.floor(h));
  const noopGrad = { addColorStop() {} };
  const stubCtx = {
    imageSmoothingEnabled: false,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    closePath() {},
    arc() {},
    fill() {},
    stroke() {},
    createRadialGradient() {
      return noopGrad;
    },
    createLinearGradient() {
      return noopGrad;
    },
  } as unknown as CanvasRenderingContext2D;

  return {
    get width() {
      return width;
    },
    set width(v: number) {
      width = Math.max(1, Math.floor(v));
    },
    get height() {
      return height;
    },
    set height(v: number) {
      height = Math.max(1, Math.floor(v));
    },
    getContext(contextId: '2d') {
      return contextId === '2d' ? stubCtx : null;
    },
    toDataURL(type = 'image/png') {
      return `data:${type};base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=`;
    },
  };
}

function defaultCreateOffscreenCanvas(w: number, h: number): OffscreenCanvasLike {
  if (defaultCanvasFactory) {
    return defaultCanvasFactory(w, h);
  }
  const g = globalThis as Record<string, unknown>;
  const OffscreenCtor = g['OffscreenCanvas'] as
    | (new (width: number, height: number) => OffscreenCanvasLike)
    | undefined;
  if (typeof OffscreenCtor === 'function') {
    return new OffscreenCtor(w, h);
  }
  return createSoftwarePixelCanvas(w, h);
}

function makeCanvas(
  w: number,
  h: number,
  factory?: OffscreenCanvasFactory,
): [OffscreenCanvasLike, CanvasRenderingContext2D] {
  const canvas = factory ? factory(w, h) : defaultCreateOffscreenCanvas(w, h);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D canvas context for pixel texture');
  }
  ctx.imageSmoothingEnabled = false;
  return [canvas, ctx];
}

export const PIXEL_MAG_FILTER = NearestFilter;
export const PIXEL_MIN_FILTER = LinearMipmapLinearFilter;

/**
 * Enforces Astra's anti-flicker pixel texture rules:
 * magFilter = NearestFilter (crisp pixels up close)
 * minFilter = LinearMipmapLinearFilter (pre-filtered mipmaps eliminate diagonal shimmer)
 * anisotropy = 4
 */
export function configurePixelTexture(
  canvas: OffscreenCanvasLike,
  repeat = true,
  isColor = true,
): CanvasTexture {
  const tex = new CanvasTexture(canvas as unknown as HTMLCanvasElement);
  tex.magFilter = NearestFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.wrapS = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  tex.wrapT = repeat ? RepeatWrapping : ClampToEdgeWrapping;
  if (isColor) {
    tex.colorSpace = SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function paintContainerTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  base: string,
  hi: string,
  lo: string,
  rusty: boolean,
): void {
  ctx.fillStyle = base;
  ctx.fillRect(ox, oy, 64, 64);

  // Vertical corrugated ribs (clean 8px period, low-frequency contrast)
  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = hi;
    ctx.fillRect(ox + x + 1, oy + 5, 2, 54);
    ctx.fillStyle = lo;
    ctx.fillRect(ox + x + 5, oy + 5, 2, 54);
  }

  // Top & bottom frame beams
  ctx.fillStyle = lo;
  ctx.fillRect(ox, oy, 64, 5);
  ctx.fillRect(ox, oy + 59, 64, 5);
  ctx.fillStyle = hi;
  ctx.fillRect(ox, oy + 1, 64, 1);
  ctx.fillRect(ox, oy + 60, 64, 1);

  // Corner steel castings
  ctx.fillStyle = PALETTE.darkMetal;
  ctx.fillRect(ox, oy, 5, 5);
  ctx.fillRect(ox + 59, oy, 5, 5);
  ctx.fillRect(ox, oy + 59, 5, 5);
  ctx.fillRect(ox + 59, oy + 59, 5, 5);

  // Subtle grime / rust patches
  for (let i = 0; i < (rusty ? 26 : 12); i++) {
    const px = Math.floor(hash2(i * 3, rusty ? 11 : 7) * 58) + 2;
    const py = Math.floor(hash2(i * 5, rusty ? 19 : 13) * 52) + 6;
    const pw = 2 + Math.floor(hash2(i, 29) * 4);
    const ph = 2 + Math.floor(hash2(i, 37) * 3);
    ctx.fillStyle = rusty ? '#63291C' : '#966A1F';
    ctx.fillRect(ox + px, oy + py, pw, ph);
  }
}

function buildContainerTexture(
  base: string,
  hi: string,
  lo: string,
  rusty: boolean,
  factory?: OffscreenCanvasFactory,
): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  paintContainerTile(ctx, 0, 0, base, hi, lo, rusty);
  return configurePixelTexture(c, true);
}

function paintBusBodyTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  // 128x64 layout: top half teal roof/upper body with dark pixel windows + 1px glint,
  // bottom half cream waist band with diagonal teal stripe and wheel arch trim.
  ctx.fillStyle = PALETTE.busTeal;
  ctx.fillRect(ox, oy, 128, 64);

  // Subtle roof highlight band
  ctx.fillStyle = PALETTE.busTealHi;
  ctx.fillRect(ox, oy, 128, 8);
  ctx.fillStyle = PALETTE.busTealLo;
  ctx.fillRect(ox, oy + 8, 128, 2);

  // Cream lower body panel
  ctx.fillStyle = PALETTE.busCream;
  ctx.fillRect(ox, oy + 38, 128, 20);
  ctx.fillStyle = PALETTE.busTealLo;
  ctx.fillRect(ox, oy + 36, 128, 2);
  ctx.fillStyle = PALETTE.darkMetal;
  ctx.fillRect(ox, oy + 58, 128, 6);

  // Diagonal retro transit accent stripes on cream skirt (matching ref 03)
  ctx.fillStyle = PALETTE.busTeal;
  for (let s = 0; s < 20; s++) {
    ctx.fillRect(ox + 10 + s, oy + 38 + Math.floor(s * 0.65), 6, 4);
    ctx.fillRect(ox + 92 + Math.floor(s * 0.7), oy + 38 + Math.floor(s * 0.75), 6, 4);
  }

  // Row of 5 crisp pixel windows with 1px diagonal cyan reflection glint
  const winStarts = [6, 28, 50, 74, 98];
  for (let i = 0; i < winStarts.length; i++) {
    const wx = winStarts[i]!;
    const ww = i === 3 ? 20 : 18;
    // Outer frame
    ctx.fillStyle = PALETTE.darkMetalLo;
    ctx.fillRect(ox + wx - 1, oy + 13, ww + 2, 20);
    // Deep glass
    ctx.fillStyle = PALETTE.busWindow;
    ctx.fillRect(ox + wx, oy + 14, ww, 18);
    // Subtle dark blue interior reflection
    ctx.fillStyle = '#253341';
    ctx.fillRect(ox + wx + 1, oy + 15, ww - 2, 5);
    // Crisp 1px diagonal glint lines
    ctx.fillStyle = PALETTE.busWindowGlint;
    for (let g = 0; g < 8; g++) {
      ctx.fillRect(ox + wx + 3 + g, oy + 24 - g, 1, 1);
      if (g < 5) {
        ctx.fillRect(ox + wx + 7 + g, oy + 25 - g, 1, 1);
      }
    }
  }

  // Double door vertical divider near middle
  ctx.fillStyle = PALETTE.darkMetalLo;
  ctx.fillRect(ox + 70, oy + 12, 2, 46);
  ctx.fillRect(ox + 72, oy + 12, 1, 46);
}

function buildBusBodyTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(128, 64, factory);
  paintBusBodyTile(ctx, 0, 0);
  return configurePixelTexture(c, false);
}

function paintConcreteWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(ox, oy, 64, 64);

  // Subtle horizontal concrete pour seams
  ctx.fillStyle = PALETTE.concreteLo;
  ctx.fillRect(ox, oy + 20, 64, 2);
  ctx.fillRect(ox, oy + 42, 64, 2);
  ctx.fillStyle = PALETTE.concreteHi;
  ctx.fillRect(ox, oy, 64, 4);
  ctx.fillRect(ox, oy + 22, 64, 1);
  ctx.fillRect(ox, oy + 44, 64, 1);

  // Vertical panel joints & gentle weather streaks
  ctx.fillStyle = PALETTE.concreteLo;
  ctx.fillRect(ox + 31, oy + 4, 2, 60);
  for (let i = 0; i < 8; i++) {
    const sx = Math.floor(hash2(i, 41) * 60) + 2;
    const sh = 10 + Math.floor(hash2(i, 53) * 18);
    ctx.fillStyle = 'rgba(72, 70, 66, 0.25)';
    ctx.fillRect(ox + sx, oy + 4, 2, sh);
  }
  // Base dirt splash
  ctx.fillStyle = '#68645B';
  ctx.fillRect(ox, oy + 57, 64, 7);
}

function buildConcreteWallTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  paintConcreteWallTile(ctx, 0, 0);
  return configurePixelTexture(c, true);
}

function paintBrickWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = PALETTE.brickMortar;
  ctx.fillRect(ox, oy, 64, 64);

  const rowH = 8;
  const brickW = 16;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 8;
    for (let col = -1; col <= 4; col++) {
      const bx = col * brickW + offset;
      const by = row * rowH;
      const x0 = Math.max(0, bx + 1);
      const x1 = Math.min(64, bx + brickW - 1);
      if (x1 <= x0) continue;
      const tone = hash2(col + 10, row + 20);
      ctx.fillStyle = tone < 0.45 ? PALETTE.brickA : tone < 0.8 ? PALETTE.brickB : '#AC5D49';
      ctx.fillRect(ox + x0, oy + by + 1, x1 - x0, rowH - 2);
      // Warm upper-left bevel pixel
      ctx.fillStyle = 'rgba(255, 224, 192, 0.14)';
      ctx.fillRect(ox + x0, oy + by + 1, x1 - x0, 1);
    }
  }
  // Top concrete cap strip
  ctx.fillStyle = PALETTE.concreteHi;
  ctx.fillRect(ox, oy, 64, 4);
}

function buildBrickWallTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  paintBrickWallTile(ctx, 0, 0);
  return configurePixelTexture(c, true);
}

function buildRoofFeltTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  ctx.fillStyle = PALETTE.roofDark;
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 16) {
    ctx.fillStyle = PALETTE.roofLine;
    ctx.fillRect(0, y, 64, 2);
    ctx.fillStyle = '#586068';
    ctx.fillRect(0, y + 2, 64, 1);
  }
  return configurePixelTexture(c, true);
}

function paintSandbagTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, s = 1): void {
  ctx.fillStyle = PALETTE.sandbag;
  ctx.fillRect(ox, oy, 32 * s, 32 * s);
  ctx.fillStyle = PALETTE.sandbagHi;
  ctx.fillRect(ox + 2 * s, oy + 2 * s, 28 * s, 6 * s);
  ctx.fillStyle = PALETTE.sandbagLo;
  ctx.fillRect(ox, oy + 26 * s, 32 * s, 6 * s);
  ctx.fillRect(ox, oy, 3 * s, 32 * s);
  ctx.fillRect(ox + 29 * s, oy, 3 * s, 32 * s);
  // Subtle burlap weave lines
  ctx.fillStyle = 'rgba(92, 72, 46, 0.28)';
  for (let y = 8; y < 26; y += 4) {
    ctx.fillRect(ox + 4 * s, oy + y * s, 24 * s, 1 * s);
  }
}

function buildSandbagTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  paintSandbagTile(ctx, 0, 0, 1);
  return configurePixelTexture(c, true);
}

function paintCargoBoxTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, s = 1): void {
  // Warm orange-brown strapped shipping carton (matching ref 03 beside the bus)
  ctx.fillStyle = PALETTE.cargoOrange;
  ctx.fillRect(ox, oy, 32 * s, 32 * s);
  ctx.fillStyle = PALETTE.cargoOrangeLo;
  ctx.fillRect(ox, oy, 32 * s, 2 * s);
  ctx.fillRect(ox, oy + 30 * s, 32 * s, 2 * s);
  ctx.fillRect(ox, oy, 2 * s, 32 * s);
  ctx.fillRect(ox + 30 * s, oy, 2 * s, 32 * s);
  // Center seam
  ctx.fillStyle = '#AD5C2F';
  ctx.fillRect(ox + 15 * s, oy + 2 * s, 2 * s, 28 * s);
  // Crisp cream cross packing straps
  ctx.fillStyle = PALETTE.cargoStrap;
  ctx.fillRect(ox + 14 * s, oy, 4 * s, 32 * s);
  ctx.fillRect(ox, oy + 14 * s, 32 * s, 4 * s);
  ctx.fillStyle = '#C9BEAA';
  ctx.fillRect(ox + 17 * s, oy, 1 * s, 32 * s);
  ctx.fillRect(ox, oy + 17 * s, 32 * s, 1 * s);
}

function buildCargoBoxTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  paintCargoBoxTile(ctx, 0, 0, 1);
  return configurePixelTexture(c, true);
}

function applyHexTint(hex: string, tintHex?: string, addHex?: string, addWeight = 0): string {
  if (!tintHex && !addHex) return hex;
  let [r, g, b] = hexToRgb(hex);
  if (tintHex) {
    const [tr, tg, tb] = hexToRgb(tintHex);
    r = (r * tr) / 255;
    g = (g * tg) / 255;
    b = (b * tb) / 255;
  }
  if (addHex && addWeight > 0) {
    const [ar, ag, ab] = hexToRgb(addHex);
    r = Math.min(255, r + ar * addWeight);
    g = Math.min(255, g + ag * addWeight);
    b = Math.min(255, b + ab * addWeight);
  }
  return `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
}

function paintPineFoliageTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  tintHex?: string,
  addHex?: string,
  addWeight = 0,
): void {
  // 64x64 POT 3-tier rounded scalloped pine-needle foliage texture (T-P1-1):
  // Warm sunlit lime-green tips -> olive mid-body -> deep spruce teal-green under-skirt (zero black grid!)
  for (let y = 0; y < 64; y++) {
    const t = y / 63;
    const baseHex =
      t < 0.36
        ? lerpHexToHex('#84AE50', '#638C3D', t / 0.36)
        : t < 0.72
          ? lerpHexToHex('#638C3D', '#3E622B', (t - 0.36) / 0.36)
          : lerpHexToHex('#3E622B', '#233D1B', (t - 0.72) / 0.28);
    ctx.fillStyle = applyHexTint(baseHex, tintHex, addHex, addWeight);
    ctx.fillRect(ox, oy + y, 64, 1);
  }

  // 3 overlapping staggered scalloped pine-needle bough bands (rounded pixel clusters, clipped cleanly inside [0..64])
  const bands: ReadonlyArray<{
    yBase: number;
    offset: number;
    hi: string;
    mid: string;
    lo: string;
    shade: string;
  }> = [
    { yBase: 6, offset: 0, hi: '#94BE5E', mid: '#749E44', lo: '#577E34', shade: '#3F6226' },
    { yBase: 26, offset: 8, hi: '#7AA34A', mid: '#567E35', lo: '#3B5E28', shade: '#2A461E' },
    { yBase: 45, offset: 4, hi: '#567A36', mid: '#3B5C28', lo: '#29441E', shade: '#1B3014' },
  ];

  const clippedFill = (x: number, y: number, w: number, h: number): void => {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(64, x + w);
    const y1 = Math.min(64, y + h);
    if (x1 > x0 && y1 > y0) {
      ctx.fillRect(ox + x0, oy + y0, x1 - x0, y1 - y0);
    }
  };

  for (let b = 0; b < bands.length; b++) {
    const band = bands[b]!;
    const shadeCol = applyHexTint(band.shade, tintHex, addHex, addWeight);
    const loCol = applyHexTint(band.lo, tintHex, addHex, addWeight);
    const midCol = applyHexTint(band.mid, tintHex, addHex, addWeight);
    const hiCol = applyHexTint(band.hi, tintHex, addHex, addWeight);

    for (let cx = -8; cx <= 72; cx += 16) {
      const bx = cx + band.offset;
      const by = band.yBase + ((Math.abs(cx) >> 4) % 2) * 2;
      ctx.fillStyle = shadeCol;
      clippedFill(bx + 2, by + 11, 12, 3);
      clippedFill(bx + 4, by + 14, 8, 2);
      ctx.fillStyle = loCol;
      clippedFill(bx + 1, by + 6, 14, 5);
      clippedFill(bx + 3, by + 10, 10, 2);
      ctx.fillStyle = midCol;
      clippedFill(bx + 2, by + 3, 12, 6);
      clippedFill(bx + 4, by + 8, 8, 2);
      ctx.fillStyle = hiCol;
      clippedFill(bx + 3, by + 1, 10, 3);
      clippedFill(bx + 5, by, 6, 2);
      clippedFill(bx + 2, by + 4, 2, 2);
      clippedFill(bx + 12, by + 4, 2, 2);
    }
  }
}

function buildPineFoliageTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  paintPineFoliageTile(ctx, 0, 0);
  return configurePixelTexture(c, true);
}

function paintDarkMetalTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, s = 1): void {
  ctx.fillStyle = PALETTE.darkMetal;
  ctx.fillRect(ox, oy, 32 * s, 32 * s);
  ctx.fillStyle = PALETTE.darkMetalHi;
  ctx.fillRect(ox + 1 * s, oy + 1 * s, 30 * s, 2 * s);
  ctx.fillRect(ox + 2 * s, oy + 2 * s, 2 * s, 2 * s);
  ctx.fillRect(ox + 28 * s, oy + 2 * s, 2 * s, 2 * s);
  ctx.fillStyle = PALETTE.darkMetalLo;
  ctx.fillRect(ox, oy + 29 * s, 32 * s, 3 * s);
}

function buildDarkMetalTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  paintDarkMetalTile(ctx, 0, 0, 1);
  return configurePixelTexture(c, true);
}

function buildIronDoorTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 64, factory);
  ctx.fillStyle = '#4B5560';
  ctx.fillRect(0, 0, 32, 64);
  // Heavy frame
  ctx.fillStyle = PALETTE.darkMetalLo;
  ctx.fillRect(0, 0, 32, 3);
  ctx.fillRect(0, 61, 32, 3);
  ctx.fillRect(0, 0, 3, 64);
  ctx.fillRect(29, 0, 3, 64);
  // Upper recessed panel
  ctx.fillStyle = '#3B444E';
  ctx.fillRect(5, 6, 22, 22);
  ctx.fillStyle = '#606D7A';
  ctx.fillRect(6, 7, 20, 2);
  // Lower hazard stripe band
  ctx.fillStyle = PALETTE.milYellow;
  ctx.fillRect(5, 44, 22, 8);
  ctx.fillStyle = PALETTE.darkMetalLo;
  for (let x = 5; x < 27; x += 6) {
    ctx.fillRect(x, 44, 3, 8);
  }
  // Door handle bar
  ctx.fillStyle = PALETTE.safeSilver;
  ctx.fillRect(21, 31, 6, 3);
  return configurePixelTexture(c, false);
}

/**
 * 128x128 4-quadrant atlas for all 4 loot container kinds:
 * TL (0..64, 0..64): wood_crate
 * TR (64..128, 0..64): toolbox
 * BL (0..64, 64..128): military_box
 * BR (64..128, 64..128): safe
 * Note: Canvas Y=0 is UV v=1, Y=128 is UV v=0.
 */
function buildContainerAtlas(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128, factory);

  // --- TL: wood_crate ---
  ctx.fillStyle = PALETTE.woodMid;
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 8; y < 56; y += 10) {
    ctx.fillStyle = PALETTE.woodLight;
    ctx.fillRect(4, y, 56, 3);
    ctx.fillStyle = PALETTE.woodDark;
    ctx.fillRect(4, y + 7, 56, 2);
  }
  ctx.fillStyle = PALETTE.woodDark;
  ctx.fillRect(0, 0, 64, 5);
  ctx.fillRect(0, 59, 64, 5);
  ctx.fillRect(0, 0, 5, 64);
  ctx.fillRect(59, 0, 5, 64);
  // Iron corner brackets
  ctx.fillStyle = PALETTE.darkMetal;
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(56, 0, 8, 8);
  ctx.fillRect(0, 56, 8, 8);
  ctx.fillRect(56, 56, 8, 8);

  // --- TR: toolbox (Red & White metal toolbox) ---
  ctx.fillStyle = PALETTE.toolboxRed;
  ctx.fillRect(64, 0, 64, 64);
  ctx.fillStyle = PALETTE.toolboxRedHi;
  ctx.fillRect(66, 2, 60, 8);
  ctx.fillStyle = PALETTE.toolboxWhite;
  ctx.fillRect(64, 24, 64, 14);
  ctx.fillStyle = PALETTE.darkMetalLo;
  ctx.fillRect(64, 22, 64, 2);
  ctx.fillRect(64, 38, 64, 2);
  // Twin silver latches
  ctx.fillStyle = PALETTE.safeSilver;
  ctx.fillRect(76, 18, 8, 10);
  ctx.fillRect(108, 18, 8, 10);

  // --- BL: military_box (Olive drab steel crate with yellow stripe) ---
  ctx.fillStyle = PALETTE.milGreen;
  ctx.fillRect(0, 64, 64, 64);
  ctx.fillStyle = PALETTE.milGreenLo;
  ctx.fillRect(0, 64, 64, 6);
  ctx.fillRect(0, 122, 64, 6);
  ctx.fillRect(0, 64, 6, 64);
  ctx.fillRect(58, 64, 6, 64);
  // Horizontal reinforcement ribs
  ctx.fillStyle = '#6A8357';
  ctx.fillRect(8, 76, 48, 3);
  ctx.fillRect(8, 108, 48, 3);
  // Yellow stencil stripe
  ctx.fillStyle = PALETTE.milYellow;
  ctx.fillRect(12, 92, 40, 6);
  ctx.fillStyle = PALETTE.darkMetal;
  ctx.fillRect(24, 93, 4, 4);
  ctx.fillRect(32, 93, 8, 4);

  // --- BR: safe (Heavy dark steel safe with silver dial) ---
  ctx.fillStyle = PALETTE.safeGray;
  ctx.fillRect(64, 64, 64, 64);
  ctx.fillStyle = PALETTE.safeGrayLo;
  ctx.fillRect(64, 64, 64, 6);
  ctx.fillRect(64, 122, 64, 6);
  ctx.fillRect(64, 64, 6, 64);
  ctx.fillRect(122, 64, 6, 64);
  // Recessed inner door
  ctx.fillStyle = '#3B434C';
  ctx.fillRect(72, 72, 48, 48);
  // Silver dial + handle
  ctx.fillStyle = PALETTE.safeSilver;
  ctx.fillRect(88, 88, 14, 14);
  ctx.fillStyle = PALETTE.darkMetalLo;
  ctx.fillRect(92, 92, 6, 6);
  ctx.fillStyle = PALETTE.safeSilver;
  ctx.fillRect(108, 92, 6, 12);

  return configurePixelTexture(c, false);
}

/**
 * 64x64 Character Palette Grid (4x4 = 16 swatch tiles of 16x16px each)
 * Allows merged low-draw-call characters with rich shaded pixel blocks.
 * Tile (col, row) where row 0 is top (canvas y 0..16, UV v 0.75..1.0):
 *  (0,0) Goose White Feather   (1,0) Helmet Olive Green  (2,0) Orange Beak/Feet  (3,0) Black Eyes/Trim
 *  (0,1) Military Backpack     (1,1) Gun Metal           (2,1) Gun Wood Stock    (3,1) Guard Blue Vest
 *  (0,2) Guard Navy Cap        (1,2) Guard Gold Badge    (2,2) Dog Tan Fur       (3,2) Dog Dark Spot
 *  (0,3) Dog Red Scarf         (1,3) Metal Silver        (2,3) Crate Wood        (3,3) White Flash
 */
function paintCharPaletteTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  mapId?: MapId,
): void {
  const isFreight = mapId === 'freight_yard';
  const isSnow = mapId === 'snow_outpost';
  const swatches: ReadonlyArray<readonly [number, number, string, string, string]> = [
    [0, 0, PALETTE.gooseWhite, '#FAF7EF', PALETTE.gooseShade],
    [1, 0, PALETTE.helmetGreen, PALETTE.helmetGreenHi, '#32452B'],
    [2, 0, PALETTE.gooseBeak, '#F58A48', PALETTE.gooseBeakLo],
    [3, 0, '#1D1A1F', '#322E36', '#110F13'],
    [0, 1, PALETTE.packGreen, '#64754F', PALETTE.packStrap],
    [1, 1, PALETTE.gunMetal, '#5D6673', '#272C33'],
    [2, 1, PALETTE.gunWood, '#A36B42', '#5F3A21'],
    // South Port boosts gantry crane industrial bright blue on swatch (3,1) & (0,2)!
    [
      3,
      1,
      isFreight ? '#2B86D6' : PALETTE.guardBlue,
      isFreight ? '#5DB4FA' : '#6485A6',
      isFreight ? '#1A5994' : '#354F69',
    ],
    [
      0,
      2,
      isFreight ? '#1B4E82' : PALETTE.guardNavy,
      isFreight ? '#2E6DAD' : '#3B5270',
      isFreight ? '#103052' : '#1B2738',
    ],
    [1, 2, PALETTE.guardGold, '#FCE07C', '#B68C2B'],
    [2, 2, PALETTE.dogTan, '#DBA762', '#9F7039'],
    [3, 2, PALETTE.dogSpot, '#91623D', '#58361E'],
    [0, 3, PALETTE.dogScarf, '#EB554A', '#9A251F'],
    [1, 3, PALETTE.safeSilver, '#DEE6EE', '#86909B'],
    [2, 3, PALETTE.woodMid, PALETTE.woodLight, PALETTE.woodDark],
    [3, 3, isSnow ? '#EFF7FD' : '#FFFFFF', '#FFFFFF', isSnow ? '#D5E8F6' : '#EFEFEF'],
  ];

  for (let i = 0; i < swatches.length; i++) {
    const [col, row, mid, hi, lo] = swatches[i]!;
    const x = ox + col * 16;
    const y = oy + row * 16;
    ctx.fillStyle = mid;
    ctx.fillRect(x, y, 16, 16);
    // Gentle top highlight & bottom shade inside each 16x16 swatch (keeps 2px safe border)
    ctx.fillStyle = hi;
    ctx.fillRect(x, y, 16, 4);
    ctx.fillStyle = lo;
    ctx.fillRect(x, y + 12, 16, 4);
  }
}

function buildCharPalette(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  paintCharPaletteTile(ctx, 0, 0);
  return configurePixelTexture(c, false);
}

/**
 * 64x64 (POT) crisp neutral-lit pixel supply crate texture for unified 2-DC InstancedMesh containers.
 * Multiplied cleanly by per-instance color (wood brown / crimson toolbox / military olive / dark gold-gray safe).
 */
function buildContainerNeutralTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  ctx.fillStyle = '#D8D8D8';
  ctx.fillRect(0, 0, 64, 64);

  // Horizontal pixel plank / structural rib shading
  for (let y = 8; y < 56; y += 10) {
    ctx.fillStyle = '#F2F2F2';
    ctx.fillRect(5, y, 54, 3);
    ctx.fillStyle = '#AEAEAE';
    ctx.fillRect(5, y + 6, 54, 2);
  }

  // Outer beveled frame border
  ctx.fillStyle = '#929292';
  ctx.fillRect(0, 0, 64, 5);
  ctx.fillRect(0, 59, 64, 5);
  ctx.fillRect(0, 0, 5, 64);
  ctx.fillRect(59, 0, 5, 64);
  ctx.fillStyle = '#FAFAFA';
  ctx.fillRect(5, 5, 54, 2);

  // Corner dark steel brackets & twin silver latch accents
  ctx.fillStyle = '#5C5C5C';
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillRect(56, 0, 8, 8);
  ctx.fillRect(0, 56, 8, 8);
  ctx.fillRect(56, 56, 8, 8);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(14, 22, 8, 10);
  ctx.fillRect(42, 22, 8, 10);
  ctx.fillStyle = '#707070';
  ctx.fillRect(16, 26, 4, 4);
  ctx.fillRect(44, 26, 4, 4);

  return configurePixelTexture(c, false, true);
}

// ============================================================================
// Wave 4 True 4-Biome Architectural & Foliage Static World Atlas Painters
// ============================================================================

/** South Port (`freight_yard`): Cool ocean-blue / dark-slate riveted steel bulkhead wall */
function paintFreightSteelWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#486077';
  ctx.fillRect(ox, oy, 64, 64);

  // Welded steel plate horizontal & vertical panels
  ctx.fillStyle = '#3A4F64';
  ctx.fillRect(ox, oy + 20, 64, 20);
  ctx.fillStyle = '#243342';
  ctx.fillRect(ox, oy + 19, 64, 2);
  ctx.fillRect(ox, oy + 40, 64, 2);
  ctx.fillRect(ox + 31, oy + 4, 2, 52);

  // Bright galvanized top steel lip & highlight bevels
  ctx.fillStyle = '#7A99B5';
  ctx.fillRect(ox, oy, 64, 4);
  ctx.fillRect(ox, oy + 21, 64, 1);
  ctx.fillRect(ox, oy + 42, 64, 1);

  // Crisp metallic steel rivets along panel perimeters
  for (let rx = 4; rx < 62; rx += 8) {
    ctx.fillStyle = '#92B1CC';
    ctx.fillRect(ox + rx, oy + 6, 2, 2);
    ctx.fillRect(ox + rx, oy + 24, 2, 2);
    ctx.fillRect(ox + rx, oy + 45, 2, 2);
    ctx.fillStyle = '#1C2836';
    ctx.fillRect(ox + rx + 1, oy + 7, 1, 1);
    ctx.fillRect(ox + rx + 1, oy + 25, 1, 1);
    ctx.fillRect(ox + rx + 1, oy + 46, 1, 1);
  }

  // Harbor safety yellow-and-navy dockside hazard curb at wall base
  ctx.fillStyle = '#1E2D3D';
  ctx.fillRect(ox, oy + 56, 64, 8);
  ctx.fillStyle = '#E6B938';
  for (let hx = 0; hx < 64; hx += 12) {
    ctx.fillRect(ox + hx, oy + 57, 6, 6);
  }
}

/** South Port (`freight_yard`): Industrial harbor corrugated blue-steel warehouse facade */
function paintFreightWarehouseWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#334A61';
  ctx.fillRect(ox, oy, 64, 64);

  // Vertical industrial cladding ribs
  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = '#476582';
    ctx.fillRect(ox + x + 1, oy + 8, 2, 48);
    ctx.fillStyle = '#223447';
    ctx.fillRect(ox + x + 5, oy + 8, 2, 48);
  }
  // Vivid marine-blue port fascia header beam
  ctx.fillStyle = '#2B79BD';
  ctx.fillRect(ox, oy, 64, 7);
  ctx.fillStyle = '#5CA4E0';
  ctx.fillRect(ox, oy, 64, 2);
  ctx.fillStyle = '#1A2B3C';
  ctx.fillRect(ox, oy + 7, 64, 2);

  // Subtle harbor sea-salt & rust wear along lower apron
  ctx.fillStyle = '#263646';
  ctx.fillRect(ox, oy + 56, 64, 8);
  for (let i = 0; i < 10; i++) {
    const rx = Math.floor(hash2(i * 5, 401) * 58) + 2;
    const ry = 46 + Math.floor(hash2(i * 3, 409) * 14);
    ctx.fillStyle = i % 2 === 0 ? '#8E412C' : '#6A3021';
    ctx.fillRect(ox + rx, oy + ry, 4, 3);
  }
}

/** South Port (`freight_yard`): Marine blue-and-white stenciled harbor cargo crate */
function paintFreightCargoBoxTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#2A6394';
  ctx.fillRect(ox, oy, 64, 64);

  // Deep navy corner frame & structural border
  ctx.fillStyle = '#193F61';
  ctx.fillRect(ox, oy, 64, 5);
  ctx.fillRect(ox, oy + 59, 64, 5);
  ctx.fillRect(ox, oy, 5, 64);
  ctx.fillRect(ox + 59, oy, 5, 64);

  // Horizontal metal crate ribs
  ctx.fillStyle = '#4081B8';
  ctx.fillRect(ox + 6, oy + 12, 52, 4);
  ctx.fillRect(ox + 6, oy + 48, 52, 4);

  // Crisp marine white cross packing bands + cargo stencil label
  ctx.fillStyle = '#EAF3FA';
  ctx.fillRect(ox + 27, oy, 10, 64);
  ctx.fillRect(ox, oy + 27, 64, 10);
  ctx.fillStyle = '#B2C8DC';
  ctx.fillRect(ox + 35, oy, 2, 64);
  ctx.fillRect(ox, oy + 35, 64, 2);

  // Marine shipping barcode stencil on upper-left quadrant
  ctx.fillStyle = '#F2F7FC';
  ctx.fillRect(ox + 9, oy + 9, 14, 12);
  ctx.fillStyle = '#1B4163';
  ctx.fillRect(ox + 11, oy + 11, 4, 8);
  ctx.fillRect(ox + 17, oy + 11, 4, 8);
}

/** South Port (`freight_yard`): Cold marine damp slate-khaki harbor sandbags */
function paintFreightSandbagTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#7E8F9C';
  ctx.fillRect(ox, oy, 64, 64);
  ctx.fillStyle = '#9FB0BC';
  ctx.fillRect(ox + 4, oy + 4, 56, 12);
  ctx.fillStyle = '#526270';
  ctx.fillRect(ox, oy + 52, 64, 12);
  ctx.fillRect(ox, oy, 6, 64);
  ctx.fillRect(ox + 58, oy, 6, 64);
  ctx.fillStyle = 'rgba(28, 44, 58, 0.32)';
  for (let y = 16; y < 52; y += 8) {
    ctx.fillRect(ox + 8, oy + y, 48, 2);
  }
}

/** South Port (`freight_yard`): Harbor port marine-blue & safety-yellow dock shuttle */
function paintFreightBusTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#255D8C';
  ctx.fillRect(ox, oy, 128, 64);
  ctx.fillStyle = '#4083BA';
  ctx.fillRect(ox, oy, 128, 8);
  ctx.fillStyle = '#EAB836';
  ctx.fillRect(ox, oy + 38, 128, 20);
  ctx.fillStyle = '#1D2936';
  ctx.fillRect(ox, oy + 58, 128, 6);
  // Dark marine windows
  const winStarts = [6, 28, 50, 74, 98];
  for (let i = 0; i < winStarts.length; i++) {
    const wx = winStarts[i]!;
    const ww = i === 3 ? 20 : 18;
    ctx.fillStyle = '#14202C';
    ctx.fillRect(ox + wx - 1, oy + 13, ww + 2, 20);
    ctx.fillStyle = '#1E344A';
    ctx.fillRect(ox + wx, oy + 14, ww, 18);
    ctx.fillStyle = '#89C4E8';
    for (let g = 0; g < 7; g++) {
      ctx.fillRect(ox + wx + 3 + g, oy + 24 - g, 1, 1);
    }
  }
}

/** Desert Depot (`desert_depot`): Warm ochre-gold rammed earth / desert sandstone wall */
function paintDesertSandstoneWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#C69254';
  ctx.fillRect(ox, oy, 64, 64);

  // Horizontal layered rammed-earth sandstone strata
  ctx.fillStyle = '#D9A96A';
  ctx.fillRect(ox, oy, 64, 6);
  ctx.fillRect(ox, oy + 18, 64, 8);
  ctx.fillStyle = '#B27C41';
  ctx.fillRect(ox, oy + 12, 64, 6);
  ctx.fillRect(ox, oy + 34, 64, 10);
  ctx.fillStyle = '#8E5B2D';
  ctx.fillRect(ox, oy + 17, 64, 2);
  ctx.fillRect(ox, oy + 43, 64, 2);

  // Sun-baked stone vertical joints & dry erosion cracks
  ctx.fillStyle = '#855329';
  ctx.fillRect(ox + 22, oy + 6, 2, 36);
  ctx.fillRect(ox + 48, oy + 26, 2, 30);
  for (let i = 0; i < 10; i++) {
    const sx = Math.floor(hash2(i * 7, 503) * 56) + 2;
    const sy = Math.floor(hash2(i * 11, 509) * 44) + 6;
    ctx.fillStyle = i % 2 === 0 ? '#E4BC82' : '#9C6333';
    ctx.fillRect(ox + sx, oy + sy, 4, 2);
  }

  // Reddish-ochre desert sand drift banked along base
  ctx.fillStyle = '#A86234';
  ctx.fillRect(ox, oy + 54, 64, 10);
  ctx.fillStyle = '#BC7442';
  ctx.fillRect(ox, oy + 54, 64, 3);
}

/** Desert Depot (`desert_depot`): Cracked sun-baked red-brown adobe/sandstone brick fort */
function paintDesertBrickWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#D4A870'; // sandy ochre mortar
  ctx.fillRect(ox, oy, 64, 64);

  const rowH = 8;
  const brickW = 16;
  for (let row = 0; row < 8; row++) {
    const offset = (row % 2) * 8;
    for (let col = -1; col <= 4; col++) {
      const bx = col * brickW + offset;
      const by = row * rowH;
      const x0 = Math.max(0, bx + 1);
      const x1 = Math.min(64, bx + brickW - 1);
      if (x1 <= x0) continue;
      const tone = hash2(col + 17, row + 31);
      ctx.fillStyle = tone < 0.4 ? '#A44E2E' : tone < 0.78 ? '#B8613B' : '#8A3E24';
      ctx.fillRect(ox + x0, oy + by + 1, x1 - x0, rowH - 2);
      ctx.fillStyle = 'rgba(255, 224, 168, 0.20)';
      ctx.fillRect(ox + x0, oy + by + 1, x1 - x0, 1);
    }
  }
  // Sun-parched dark weathering cracks across bricks
  ctx.fillStyle = '#5E2918';
  ctx.fillRect(ox + 18, oy + 14, 2, 10);
  ctx.fillRect(ox + 20, oy + 22, 2, 8);
  ctx.fillRect(ox + 46, oy + 32, 2, 12);
  ctx.fillRect(ox + 44, oy + 42, 2, 6);

  // Warm sunlit sandstone parapet coping strip on top
  ctx.fillStyle = '#E2B87A';
  ctx.fillRect(ox, oy, 64, 5);
  ctx.fillStyle = '#BA894E';
  ctx.fillRect(ox, oy + 4, 64, 1);
}

/** Desert Depot (`desert_depot`): Military olive-green / khaki desert supply crate */
function paintDesertCargoBoxTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#6E7443'; // military desert olive
  ctx.fillRect(ox, oy, 64, 64);

  // Dark olive armored frame
  ctx.fillStyle = '#474C2A';
  ctx.fillRect(ox, oy, 64, 5);
  ctx.fillRect(ox, oy + 59, 64, 5);
  ctx.fillRect(ox, oy, 5, 64);
  ctx.fillRect(ox + 59, oy, 5, 64);

  // Khaki inner recessed supply panel
  ctx.fillStyle = '#8F8D58';
  ctx.fillRect(ox + 7, oy + 7, 50, 50);
  ctx.fillStyle = '#5D6337';
  ctx.fillRect(ox + 11, oy + 11, 42, 42);

  // Sand-gold tactical cross straps & stencil badge
  ctx.fillStyle = '#D8BA74';
  ctx.fillRect(ox + 27, oy, 10, 64);
  ctx.fillRect(ox, oy + 27, 64, 10);
  ctx.fillStyle = '#A88A48';
  ctx.fillRect(ox + 35, oy, 2, 64);
  ctx.fillRect(ox, oy + 35, 64, 2);

  // Corner metal bolts
  ctx.fillStyle = '#3B3624';
  ctx.fillRect(ox + 1, oy + 1, 6, 6);
  ctx.fillRect(ox + 57, oy + 1, 6, 6);
  ctx.fillRect(ox + 1, oy + 57, 6, 6);
  ctx.fillRect(ox + 57, oy + 57, 6, 6);
}

/** Desert Depot (`desert_depot`): Pale cream-tan military desert sandbags */
function paintDesertSandbagTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#DEC28A';
  ctx.fillRect(ox, oy, 64, 64);
  ctx.fillStyle = '#F2DBA8';
  ctx.fillRect(ox + 4, oy + 4, 56, 12);
  ctx.fillStyle = '#AA8A52';
  ctx.fillRect(ox, oy + 52, 64, 12);
  ctx.fillRect(ox, oy, 6, 64);
  ctx.fillRect(ox + 58, oy, 6, 64);
  ctx.fillStyle = 'rgba(130, 92, 42, 0.30)';
  for (let y = 16; y < 52; y += 8) {
    ctx.fillRect(ox + 8, oy + y, 48, 2);
  }
}

/** Desert Depot (`desert_depot`): Sun-bleached ochre-khaki & terracotta desert depot bus */
function paintDesertBusTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#C9934E';
  ctx.fillRect(ox, oy, 128, 64);
  ctx.fillStyle = '#E2B470';
  ctx.fillRect(ox, oy, 128, 8);
  ctx.fillStyle = '#E8D2A8';
  ctx.fillRect(ox, oy + 38, 128, 20);
  ctx.fillStyle = '#B8472C';
  ctx.fillRect(ox, oy + 35, 128, 4);
  ctx.fillStyle = '#4A362A';
  ctx.fillRect(ox, oy + 58, 128, 6);

  // Diagonal terracotta desert stripes
  ctx.fillStyle = '#B8472C';
  for (let s = 0; s < 18; s++) {
    ctx.fillRect(ox + 10 + s, oy + 39 + Math.floor(s * 0.65), 6, 4);
    ctx.fillRect(ox + 94 + Math.floor(s * 0.7), oy + 39 + Math.floor(s * 0.72), 6, 4);
  }
  const winStarts = [6, 28, 50, 74, 98];
  for (let i = 0; i < winStarts.length; i++) {
    const wx = winStarts[i]!;
    const ww = i === 3 ? 20 : 18;
    ctx.fillStyle = '#3D2B20';
    ctx.fillRect(ox + wx - 1, oy + 13, ww + 2, 20);
    ctx.fillStyle = '#2B2420';
    ctx.fillRect(ox + wx, oy + 14, ww, 18);
    ctx.fillStyle = '#DFB67E';
    for (let g = 0; g < 7; g++) {
      ctx.fillRect(ox + wx + 3 + g, oy + 24 - g, 1, 1);
    }
  }
}

/** Desert Depot (`desert_depot`): Parched olive-ochre arid desert scrub-pine / cactus-olive foliage */
function paintDesertPineTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, outer = false): void {
  const topCol = outer ? '#9A844C' : '#B09854';
  const midCol = outer ? '#786438' : '#8A733B';
  const loCol = outer ? '#544324' : '#635027';
  const darkCol = outer ? '#382B16' : '#403118';

  for (let y = 0; y < 64; y++) {
    const t = y / 63;
    ctx.fillStyle =
      t < 0.36
        ? lerpHexToHex(topCol, midCol, t / 0.36)
        : t < 0.72
          ? lerpHexToHex(midCol, loCol, (t - 0.36) / 0.36)
          : lerpHexToHex(loCol, darkCol, (t - 0.72) / 0.28);
    ctx.fillRect(ox, oy + y, 64, 1);
  }
  // Parched jagged scrub-bough clusters (dry ochre-olive, zero lush emerald!)
  const rows = [6, 26, 45];
  for (let r = 0; r < rows.length; r++) {
    const by = rows[r]!;
    const hi = r === 0 ? '#C2AA62' : r === 1 ? '#9E8748' : '#7A6634';
    const sh = r === 0 ? '#68552A' : r === 1 ? '#4E3E1E' : '#332713';
    for (let cx = 0; cx < 64; cx += 16) {
      const bx = (cx + r * 6) % 64;
      const w = Math.min(12, 64 - bx);
      ctx.fillStyle = sh;
      ctx.fillRect(ox + bx, oy + by + 9, w, 4);
      ctx.fillStyle = hi;
      ctx.fillRect(ox + bx + 1, oy + by + 1, Math.max(2, w - 2), 4);
    }
  }
}

/** Snow Outpost (`snow_outpost`): Thick snow-eave dark brown polar timber log outpost wall */
function paintSnowLogWallTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, timberBrickVariant: boolean): void {
  // Lower 48px: deep polar dark-brown horizontal log timber wall
  ctx.fillStyle = timberBrickVariant ? '#4F3524' : '#5B3E2B';
  ctx.fillRect(ox, oy, 64, 64);

  const logH = 8;
  for (let row = 2; row < 8; row++) {
    const y = row * logH;
    const tone = hash2(row + 3, timberBrickVariant ? 613 : 601);
    ctx.fillStyle = tone < 0.5 ? '#6A4932' : '#583B28';
    ctx.fillRect(ox, oy + y + 1, 64, logH - 2);
    // Warm top wood grain highlight
    ctx.fillStyle = '#825D42';
    ctx.fillRect(ox, oy + y + 1, 64, 2);
    // Deep recessed log groove + frosted ice-blue snow dust wedged in seam
    ctx.fillStyle = '#332015';
    ctx.fillRect(ox, oy + y + logH - 1, 64, 1);
    ctx.fillStyle = '#CDE1F0';
    ctx.fillRect(ox + ((row * 11) % 32), oy + y + 1, 14, 1);
    ctx.fillRect(ox + ((row * 19 + 22) % 44), oy + y + 1, 10, 1);
  }

  // Timber corner post / cross-beam framing for brick_wall variant
  if (timberBrickVariant) {
    ctx.fillStyle = '#3B2518';
    ctx.fillRect(ox, oy + 14, 7, 50);
    ctx.fillRect(ox + 57, oy + 14, 7, 50);
    ctx.fillStyle = '#7C5A40';
    ctx.fillRect(ox + 2, oy + 16, 2, 46);
    ctx.fillRect(ox + 59, oy + 16, 2, 46);
  } else {
    // Vertical frosted log joint seam
    ctx.fillStyle = '#332015';
    ctx.fillRect(ox + 31, oy + 14, 2, 44);
  }

  // Thick banked snowdrift along wall foot (y=56..64)
  ctx.fillStyle = '#DCECF8';
  ctx.fillRect(ox, oy + 57, 64, 7);
  ctx.fillStyle = '#F2F8FD';
  ctx.fillRect(ox, oy + 56, 64, 3);

  // Thick fluffy overhanging white snowdrift roof-eave (y=0..16) + dangling pixel icicles!
  ctx.fillStyle = '#F3F9FE';
  ctx.fillRect(ox, oy, 64, 12);
  ctx.fillStyle = '#D5E8F7';
  ctx.fillRect(ox, oy + 10, 64, 5);
  ctx.fillStyle = '#A6C6DF';
  ctx.fillRect(ox, oy + 14, 64, 2);
  // Scalloped snow overhang puffs & icy drip icicles
  for (let ix = 2; ix < 62; ix += 8) {
    const drop = 2 + Math.floor(hash2(ix, 619) * 5);
    ctx.fillStyle = '#EDF6FD';
    ctx.fillRect(ox + ix, oy + 12, 6, 3);
    ctx.fillStyle = '#B8D8EE';
    ctx.fillRect(ox + ix + 2, oy + 15, 2, drop);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(ox + ix + 2, oy + 15, 1, Math.max(1, drop - 1));
  }
}

/** Snow Outpost (`snow_outpost`): Snow-covered ice-blue-gray military supply crate (zero orange cardboard!) */
function paintSnowCargoBoxTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  // Cold polar ice-blue-gray steel military supply crate body
  ctx.fillStyle = '#567288';
  ctx.fillRect(ox, oy, 64, 64);

  // Dark steel border frame
  ctx.fillStyle = '#2F4354';
  ctx.fillRect(ox, oy, 64, 4);
  ctx.fillRect(ox, oy + 59, 64, 5);
  ctx.fillRect(ox, oy, 5, 64);
  ctx.fillRect(ox + 59, oy, 5, 64);

  // Frosted blue-gray inner reinforcement ribs
  ctx.fillStyle = '#7392AA';
  ctx.fillRect(ox + 7, oy + 20, 50, 4);
  ctx.fillRect(ox + 7, oy + 48, 50, 4);

  // Crisp frost-white tactical cross bands
  ctx.fillStyle = '#CFE4F4';
  ctx.fillRect(ox + 28, oy + 14, 8, 50);
  ctx.fillRect(ox, oy + 32, 64, 8);
  ctx.fillStyle = '#9BB8CE';
  ctx.fillRect(ox + 34, oy + 14, 2, 50);
  ctx.fillRect(ox, oy + 38, 64, 2);

  // Thick gleaming snow blanket piled across top 17px of crate!
  ctx.fillStyle = '#F2F8FE';
  ctx.fillRect(ox, oy, 64, 13);
  ctx.fillStyle = '#D2E6F6';
  ctx.fillRect(ox, oy + 12, 64, 5);
  ctx.fillStyle = '#A4C3DB';
  ctx.fillRect(ox, oy + 16, 64, 2);
  for (let sx = 3; sx < 60; sx += 10) {
    ctx.fillStyle = '#EEF7FE';
    ctx.fillRect(ox + sx, oy + 14, 6, 4);
  }
}

/** Snow Outpost (`snow_outpost`): Snow-blanketed arctic shipping container */
function paintSnowContainerTile(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  base: string,
  hi: string,
  lo: string,
  rusty: boolean,
): void {
  paintContainerTile(ctx, ox, oy, base, hi, lo, rusty);
  // Thick snowdrift blanket along top of container + frost rim
  ctx.fillStyle = '#F2F9FE';
  ctx.fillRect(ox, oy, 64, 12);
  ctx.fillStyle = '#D1E5F5';
  ctx.fillRect(ox, oy + 11, 64, 4);
  ctx.fillStyle = '#9EBED8';
  ctx.fillRect(ox, oy + 14, 64, 2);
  for (let ix = 4; ix < 60; ix += 9) {
    ctx.fillStyle = '#E8F4FC';
    ctx.fillRect(ox + ix, oy + 13, 5, 3);
  }
}

/** Snow Outpost (`snow_outpost`): Snow-blanketed arctic sandbags */
function paintSnowSandbagTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#8AA1B4';
  ctx.fillRect(ox, oy, 64, 64);
  ctx.fillStyle = '#5F7688';
  ctx.fillRect(ox, oy + 50, 64, 14);
  ctx.fillRect(ox, oy, 5, 64);
  ctx.fillRect(ox + 59, oy, 5, 64);
  // Thick white snow blanket across top of sandbags
  ctx.fillStyle = '#F2F8FD';
  ctx.fillRect(ox, oy, 64, 18);
  ctx.fillStyle = '#D4E7F6';
  ctx.fillRect(ox, oy + 16, 64, 6);
  ctx.fillStyle = '#A8C5DC';
  ctx.fillRect(ox, oy + 21, 64, 2);
}

/** Snow Outpost (`snow_outpost`): Snow-capped polar expedition tracked bus */
function paintSnowBusTile(ctx: CanvasRenderingContext2D, ox: number, oy: number): void {
  ctx.fillStyle = '#4B7692';
  ctx.fillRect(ox, oy, 128, 64);
  // Heavy snow-blanketed bus roof
  ctx.fillStyle = '#F2F9FE';
  ctx.fillRect(ox, oy, 128, 11);
  ctx.fillStyle = '#CEE3F4';
  ctx.fillRect(ox, oy + 10, 128, 4);
  // Frosted pale-ice lower body
  ctx.fillStyle = '#D6E8F5';
  ctx.fillRect(ox, oy + 38, 128, 20);
  ctx.fillStyle = '#2B4457';
  ctx.fillRect(ox, oy + 58, 128, 6);
  const winStarts = [6, 28, 50, 74, 98];
  for (let i = 0; i < winStarts.length; i++) {
    const wx = winStarts[i]!;
    const ww = i === 3 ? 20 : 18;
    ctx.fillStyle = '#1E2D3B';
    ctx.fillRect(ox + wx - 1, oy + 14, ww + 2, 19);
    ctx.fillStyle = '#274359';
    ctx.fillRect(ox + wx, oy + 15, ww, 17);
    // Frosted snow corners on glass
    ctx.fillStyle = '#E2F1FA';
    ctx.fillRect(ox + wx, oy + 15, ww, 3);
    for (let g = 0; g < 7; g++) {
      ctx.fillRect(ox + wx + 3 + g, oy + 25 - g, 1, 1);
    }
  }
}

/**
 * Snow Outpost (`snow_outpost`): Heavy dazzling white snow-crowned polar arctic spruce!
 * Upper 40% is pure luminous snowdrift crown; every lower scalloped bough carries an 8px thick snow blanket
 * over deep frosty arctic-spruce shadow needles (completely eliminates snowless green pines!).
 */
function paintSnowPineTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, outer = false): void {
  const snowHi = outer ? '#DCECF7' : '#F4FAFF';
  const snowMid = outer ? '#B8D4D8' : '#DCECF8';
  const snowShadow = outer ? '#688292' : '#9EC0D9';
  const spruceMid = outer ? '#2C4654' : '#2C4F5C';
  const spruceDark = outer ? '#192C36' : '#18313D';

  // Background gradient: luminous snow crown -> cool icy snow -> deep frosted spruce underside
  for (let y = 0; y < 64; y++) {
    const t = y / 63;
    ctx.fillStyle =
      t < 0.34
        ? lerpHexToHex(snowHi, snowMid, t / 0.34)
        : t < 0.62
          ? lerpHexToHex(snowMid, snowShadow, (t - 0.34) / 0.28)
          : lerpHexToHex(spruceMid, spruceDark, (t - 0.62) / 0.38);
    ctx.fillRect(ox, oy + y, 64, 1);
  }

  const clippedFill = (x: number, y: number, w: number, h: number): void => {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(64, x + w);
    const y1 = Math.min(64, y + h);
    if (x1 > x0 && y1 > y0) {
      ctx.fillRect(ox + x0, oy + y0, x1 - x0, y1 - y0);
    }
  };

  // 3 heavily snow-laden scalloped evergreen bough tiers
  const boughRows = [
    { yBase: 4, offset: 0, snowThick: 10 },
    { yBase: 24, offset: 8, snowThick: 9 },
    { yBase: 44, offset: 4, snowThick: 8 },
  ];
  for (let b = 0; b < boughRows.length; b++) {
    const row = boughRows[b]!;
    for (let cx = -8; cx <= 72; cx += 16) {
      const bx = cx + row.offset;
      const by = row.yBase + ((Math.abs(cx) >> 4) % 2) * 2;
      // Deep frosted spruce needle underside framing each bough
      ctx.fillStyle = spruceDark;
      clippedFill(bx + 2, by + row.snowThick + 2, 12, 5);
      ctx.fillStyle = spruceMid;
      clippedFill(bx + 1, by + row.snowThick, 14, 3);
      // Thick pillowy snow shelf blanketing the top of every bough!
      ctx.fillStyle = snowShadow;
      clippedFill(bx + 1, by + row.snowThick - 3, 14, 4);
      ctx.fillStyle = snowMid;
      clippedFill(bx + 1, by + 2, 14, row.snowThick - 3);
      ctx.fillStyle = snowHi;
      clippedFill(bx + 2, by, 12, Math.max(4, row.snowThick - 5));
      clippedFill(bx + 4, by - 1, 8, 2);
    }
  }
}

/** Tile (2, 3): Dedicated biome top-cap surface (snowdrift / sandstone / riveted harbor steel / concrete) */
function paintBiomeCapTile(ctx: CanvasRenderingContext2D, ox: number, oy: number, mapId?: MapId): void {
  if (mapId === 'snow_outpost') {
    ctx.fillStyle = '#EEF7FD';
    ctx.fillRect(ox, oy, 64, 64);
    ctx.fillStyle = '#D6E9F7';
    for (let y = 8; y < 60; y += 14) {
      ctx.fillRect(ox + 4, oy + y, 56, 4);
    }
    ctx.fillStyle = '#F7FBFF';
    ctx.fillRect(ox + 2, oy + 2, 60, 14);
    ctx.fillStyle = '#B8D4E8';
    ctx.fillRect(ox, oy + 58, 64, 6);
    return;
  }
  if (mapId === 'desert_depot') {
    ctx.fillStyle = '#D8A96B';
    ctx.fillRect(ox, oy, 64, 64);
    ctx.fillStyle = '#E6BD83';
    ctx.fillRect(ox + 2, oy + 2, 60, 12);
    ctx.fillStyle = '#B07D44';
    ctx.fillRect(ox, oy + 58, 64, 6);
    return;
  }
  if (mapId === 'freight_yard') {
    ctx.fillStyle = '#536D86';
    ctx.fillRect(ox, oy, 64, 64);
    ctx.fillStyle = '#7391AD';
    ctx.fillRect(ox + 2, oy + 2, 60, 8);
    ctx.fillStyle = '#2F4254';
    ctx.fillRect(ox, oy + 58, 64, 6);
    return;
  }
  // bus_alley / hideout_yard default concrete cap
  ctx.fillStyle = PALETTE.concreteHi;
  ctx.fillRect(ox, oy, 64, 64);
  ctx.fillStyle = PALETTE.concreteLo;
  ctx.fillRect(ox, oy + 58, 64, 6);
}

/**
 * 256x256 (POT) Biome-Specific Unified Static World Atlas (4x4 grid of 64x64 tiles, +0 extra DC!).
 * Row 0 (y=0..64):   (0,0) containerYellow | (1,0) containerRust | (2,0) concreteWall | (3,0) brickWall
 * Row 1 (y=64..128): (0,1) sandbag         | (1,1) cargoBox      | (2,1) darkMetal    | (3,1) charPalette (4x4 swatches)
 * Row 2 (y=128..192):(0..1,2) busBody (128x64)                   | (2,2) pineFoliage  | (3,2) pineFoliageSnow
 * Row 3 (y=192..256):(0,3) pineOuter       | (1,3) pineOuterSnow | (2,3) biomeCap     | (3,3) reserved
 */
export function createStaticWorldAtlas(
  mapId?: MapId,
  createCanvas?: OffscreenCanvasFactory,
): CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256, createCanvas);

  if (mapId === 'freight_yard') {
    ctx.fillStyle = '#486077';
    ctx.fillRect(0, 0, 256, 256);
    // Row 0: Vivid marine yellow + deep harbor ocean-blue/rust containers + riveted steel walls
    paintContainerTile(ctx, 0, 0, '#EEBC32', '#FFE06A', '#B58116', false);
    ctx.fillStyle = '#F2F7FC';
    ctx.fillRect(8, 26, 48, 5); // crisp marine shipping stencil stripe
    paintContainerTile(ctx, 64, 0, '#235884', '#3E7EB2', '#153857', true);
    ctx.fillStyle = '#EAF3FA';
    ctx.fillRect(72, 26, 48, 5);
    paintFreightSteelWallTile(ctx, 128, 0);
    paintFreightWarehouseWallTile(ctx, 192, 0);
    // Row 1: Coastal slate sandbags + marine blue-white freight crates + galvanized metal + crane blue palette
    paintFreightSandbagTile(ctx, 0, 64);
    paintFreightCargoBoxTile(ctx, 64, 64);
    paintDarkMetalTile(ctx, 128, 64, 2);
    paintCharPaletteTile(ctx, 192, 64, mapId);
    // Row 2 & 3: Port shuttle + deep coastal teal-spruce harbor pines
    paintFreightBusTile(ctx, 0, 128);
    paintPineFoliageTile(ctx, 128, 128, '#4F8A8C', '#0E2430', 0.20);
    paintSnowPineTile(ctx, 192, 128, false);
    paintPineFoliageTile(ctx, 0, 192, '#3D6B72', '#0C1E28', 0.18);
    paintSnowPineTile(ctx, 64, 192, true);
    paintBiomeCapTile(ctx, 128, 192, mapId);
    return configurePixelTexture(c, false, true);
  }

  if (mapId === 'desert_depot') {
    ctx.fillStyle = '#C69254';
    ctx.fillRect(0, 0, 256, 256);
    // Row 0: Sun-baked ochre & terracotta containers + rammed-earth sandstone + cracked red-brown adobe fort
    paintContainerTile(ctx, 0, 0, '#DCA046', '#F2C16E', '#A16922', false);
    paintContainerTile(ctx, 64, 0, '#B54B2E', '#D46B49', '#7B2C18', true);
    paintDesertSandstoneWallTile(ctx, 128, 0);
    paintDesertBrickWallTile(ctx, 192, 0);
    // Row 1: Cream-tan desert military sandbags + olive/khaki military supply crates
    paintDesertSandbagTile(ctx, 0, 64);
    paintDesertCargoBoxTile(ctx, 64, 64);
    paintDarkMetalTile(ctx, 128, 64, 2);
    paintCharPaletteTile(ctx, 192, 64, mapId);
    // Row 2 & 3: Sun-faded desert bus + dry parched olive-brown desert scrub pines (ZERO lush green!)
    paintDesertBusTile(ctx, 0, 128);
    paintDesertPineTile(ctx, 128, 128, false);
    paintDesertPineTile(ctx, 192, 128, false);
    paintDesertPineTile(ctx, 0, 192, true);
    paintDesertPineTile(ctx, 64, 192, true);
    paintBiomeCapTile(ctx, 128, 192, mapId);
    return configurePixelTexture(c, false, true);
  }

  if (mapId === 'snow_outpost') {
    ctx.fillStyle = '#DCECF8';
    ctx.fillRect(0, 0, 256, 256);
    // Row 0: Snow-blanketed polar containers + thick snow-eave dark brown polar timber outpost walls!
    paintSnowContainerTile(ctx, 0, 0, '#D4A048', '#EBC172', '#9A6C26', false);
    paintSnowContainerTile(ctx, 64, 0, '#8E4944', '#B0665F', '#5E2C28', true);
    paintSnowLogWallTile(ctx, 128, 0, false);
    paintSnowLogWallTile(ctx, 192, 0, true);
    // Row 1: Snow-capped sandbags + snow-covered ice-blue-gray military supply crates (ZERO orange cartons!)
    paintSnowSandbagTile(ctx, 0, 64);
    paintSnowCargoBoxTile(ctx, 64, 64);
    paintDarkMetalTile(ctx, 128, 64, 2);
    paintCharPaletteTile(ctx, 192, 64, mapId);
    // Row 2 & 3: Snow-blanketed polar bus + heavily snow-crowned white-top arctic spruces (ZERO green pines!)
    paintSnowBusTile(ctx, 0, 128);
    paintSnowPineTile(ctx, 128, 128, false);
    paintSnowPineTile(ctx, 192, 128, false);
    paintSnowPineTile(ctx, 0, 192, true);
    paintSnowPineTile(ctx, 64, 192, true);
    paintBiomeCapTile(ctx, 128, 192, mapId);
    return configurePixelTexture(c, false, true);
  }

  // Default: bus_alley / hideout_yard (classic red brick, weathered gray concrete, teal bus, orange cartons, green pines)
  ctx.fillStyle = PALETTE.concrete;
  ctx.fillRect(0, 0, 256, 256);

  // Row 0
  paintContainerTile(ctx, 0, 0, PALETTE.containerYellow, PALETTE.containerYellowHi, PALETTE.containerYellowLo, false);
  paintContainerTile(ctx, 64, 0, PALETTE.containerRust, PALETTE.containerRustHi, PALETTE.containerRustLo, true);
  paintConcreteWallTile(ctx, 128, 0);
  paintBrickWallTile(ctx, 192, 0);

  // Row 1
  paintSandbagTile(ctx, 0, 64, 2);
  paintCargoBoxTile(ctx, 64, 64, 2);
  paintDarkMetalTile(ctx, 128, 64, 2);
  paintCharPaletteTile(ctx, 192, 64, mapId);

  // Row 2
  paintBusBodyTile(ctx, 0, 128);
  paintPineFoliageTile(ctx, 128, 128);
  paintSnowPineTile(ctx, 192, 128, false);

  // Row 3
  paintPineFoliageTile(ctx, 0, 192, '#768272');
  paintSnowPineTile(ctx, 64, 192, true);
  paintBiomeCapTile(ctx, 128, 192, mapId);

  return configurePixelTexture(c, false, true);
}

function buildStaticWorldAtlas(factory?: OffscreenCanvasFactory): CanvasTexture {
  return createStaticWorldAtlas('bus_alley', factory);
}

function buildGrassBladeTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16, factory);
  ctx.clearRect(0, 0, 16, 16);
  // 3 tapered pixel grass blades in one tuft
  const blades: ReadonlyArray<readonly [number, number, number, number]> = [
    [2, 5, 3, 11],
    [6, 2, 4, 14],
    [11, 6, 3, 10],
  ];
  for (let i = 0; i < blades.length; i++) {
    const [bx, topY, bw, bh] = blades[i]!;
    for (let y = topY; y < 16; y++) {
      const t = (y - topY) / bh;
      const curW = t < 0.28 ? 1 : t < 0.6 ? Math.min(2, bw) : bw;
      const offsetX = Math.floor((bw - curW) * 0.5);
      ctx.fillStyle = t < 0.3 ? '#80A248' : t < 0.72 ? '#547334' : '#2C3F1E';
      ctx.fillRect(bx + offsetX, y, curW, 1);
    }
  }
  return configurePixelTexture(c, false);
}

function buildContactShadowTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  ctx.clearRect(0, 0, 32, 32);
  // Feathered warm deep-brown grounded pressure shadow (T-P1-2: firmly grounds goose, dogs & props)
  const grad = ctx.createRadialGradient(16, 16, 1.5, 16, 16, 15.5);
  grad.addColorStop(0, 'rgba(22, 14, 9, 0.80)');
  grad.addColorStop(0.42, 'rgba(22, 14, 9, 0.52)');
  grad.addColorStop(0.75, 'rgba(22, 14, 9, 0.20)');
  grad.addColorStop(1, 'rgba(22, 14, 9, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  return configurePixelTexture(c, false, false);
}

/**
 * 64x64 (POT) seamless dark forest leaf-litter & damp earth tile texture (V4).
 * Replaces flat dark void outside perimeter walls so outer pine woods feel grounded.
 */
function buildForestFloorTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  const step = 2;
  for (let y = 0; y < 64; y += step) {
    for (let x = 0; x < 64; x += step) {
      // Periodic 2D coordinates for seamless repeat tiling
      const tx = ((x % 64) + 64) % 64;
      const ty = ((y % 64) + 64) % 64;
      const n1 = Math.sin((tx / 64) * Math.PI * 2) * Math.cos((ty / 64) * Math.PI * 2) * 0.25 + 0.5;
      const n2 = hash2(tx >> 2, ty >> 2);
      const blend = n1 * 0.55 + n2 * 0.45;
      ctx.fillStyle =
        blend < 0.5
          ? lerpHex('#1F261B', '#283121', blend * 2)
          : lerpHex('#283121', '#323A27', (blend - 0.5) * 2);
      ctx.fillRect(x, y, step, step);
    }
  }

  // Scattered warm-brown fallen leaves & dark moss patches (low-frequency, anti-shimmer)
  for (let i = 0; i < 38; i++) {
    const lx = Math.floor(hash2(i * 3, 71) * 60) + 1;
    const ly = Math.floor(hash2(i * 5, 89) * 60) + 1;
    const lw = 2 + Math.floor(hash2(i, 97) * 3);
    const lh = 2 + Math.floor(hash2(i, 103) * 2);
    const pick = hash2(i, 113);
    ctx.fillStyle = pick < 0.45 ? '#3C3222' : pick < 0.8 ? '#2F3B24' : '#4A3C26';
    ctx.fillRect(lx, ly, lw, lh);
  }
  return configurePixelTexture(c, true, true);
}

/**
 * 64x64 (POT) seamless deep harbor ocean water texture with crisp horizontal pixel ripples
 * for South Port (freight_yard). Replaces dark forest void with cool coastal sea.
 */
function buildHarborWaterTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  const step = 2;
  for (let y = 0; y < 64; y += step) {
    for (let x = 0; x < 64; x += step) {
      const u = (x / 64) * Math.PI * 2;
      const v = (y / 64) * Math.PI * 2;
      // Seamless periodic ocean swell + subtle chop
      const wave =
        Math.sin(v * 3 + Math.sin(u) * 0.9) * 0.34 +
        Math.cos(u * 2 - v * 2) * 0.16 +
        0.5;
      const clamped = wave < 0 ? 0 : wave > 1 ? 1 : wave;
      ctx.fillStyle =
        clamped < 0.5
          ? lerpHex('#0F2740', '#183C5E', clamped * 2)
          : lerpHex('#183C5E', '#23527A', (clamped - 0.5) * 2);
      ctx.fillRect(x, y, step, step);
    }
  }

  // Crisp pixel sunlit wave crests (horizontal shimmer strips, low-frequency anti-flicker)
  for (let i = 0; i < 24; i++) {
    const wx = Math.floor(hash2(i * 3, 131) * 54) + 2;
    const wy = Math.floor(hash2(i * 5, 149) * 60) + 2;
    const ww = 4 + Math.floor(hash2(i, 157) * 6);
    const bright = hash2(i, 163) > 0.55;
    ctx.fillStyle = bright ? '#4B88B8' : '#31648F';
    ctx.fillRect(wx, wy, ww, 2);
    if (bright) {
      ctx.fillStyle = '#74B0DA';
      ctx.fillRect(wx + 1, wy, Math.max(2, ww - 3), 1);
    }
  }
  return configurePixelTexture(c, true, true);
}

/**
 * 64x64 (POT) seamless ochre red-earth gobi desert sand dune & gravel tile texture
 * for Desert Depot (desert_depot). Zero green grass or pine foliage!
 */
function buildDesertSandTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  const step = 2;
  for (let y = 0; y < 64; y += step) {
    for (let x = 0; x < 64; x += step) {
      const u = (x / 64) * Math.PI * 2;
      const v = (y / 64) * Math.PI * 2;
      // Seamless wind-carved diagonal sand dune ripples
      const ripple =
        Math.sin(u * 2 + v * 3 + Math.sin(u) * 0.7) * 0.30 +
        Math.cos(u - v * 2) * 0.14 +
        0.5;
      const grain = (hash2(x >> 2, y >> 2) - 0.5) * 0.14;
      const t = Math.max(0, Math.min(1, ripple + grain));
      ctx.fillStyle =
        t < 0.5
          ? lerpHex('#8A4C2B', '#AB673A', t * 2)
          : lerpHex('#AB673A', '#C8844D', (t - 0.5) * 2);
      ctx.fillRect(x, y, step, step);
    }
  }

  // Scattered ochre sandstone gravel & sun-baked terracotta pebbles
  for (let i = 0; i < 34; i++) {
    const px = Math.floor(hash2(i * 3, 173) * 60) + 1;
    const py = Math.floor(hash2(i * 5, 181) * 60) + 1;
    const pw = 2 + Math.floor(hash2(i, 191) * 3);
    const ph = 2 + Math.floor(hash2(i, 197) * 2);
    const pick = hash2(i, 199);
    ctx.fillStyle = pick < 0.45 ? '#6B361C' : pick < 0.8 ? '#7F4426' : '#DDA068';
    ctx.fillRect(px, py, pw, ph);
  }
  return configurePixelTexture(c, true, true);
}

/**
 * 64x64 (POT) seamless ice-blue deep winter snowfield floor texture
 * for Snow Outpost (snow_outpost). Soft cool blue-white snowdrifts (never harsh pure white).
 */
function buildSnowFloorTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  const step = 2;
  for (let y = 0; y < 64; y += step) {
    for (let x = 0; x < 64; x += step) {
      const u = (x / 64) * Math.PI * 2;
      const v = (y / 64) * Math.PI * 2;
      // Seamless gentle wind-blown snowdrift hollows & crests
      const drift =
        Math.sin(u * 2 + v) * 0.25 +
        Math.cos(v * 2 - u) * 0.18 +
        0.5;
      const grain = (hash2(x >> 2, y >> 2) - 0.5) * 0.10;
      const t = Math.max(0, Math.min(1, drift + grain));
      ctx.fillStyle =
        t < 0.5
          ? lerpHex('#8AA7BE', '#A8C1D6', t * 2)
          : lerpHex('#A8C1D6', '#C6D9E8', (t - 0.5) * 2);
      ctx.fillRect(x, y, step, step);
    }
  }

  // Subtle icy shadow hollows & frosted earth specks
  for (let i = 0; i < 24; i++) {
    const sx = Math.floor(hash2(i * 3, 227) * 58) + 2;
    const sy = Math.floor(hash2(i * 5, 229) * 58) + 2;
    const sw = 3 + Math.floor(hash2(i, 233) * 4);
    const sh = 2;
    const pick = hash2(i, 241);
    ctx.fillStyle = pick < 0.5 ? '#7593AD' : '#DCEAF4';
    ctx.fillRect(sx, sy, sw, sh);
  }
  return configurePixelTexture(c, true, true);
}

/**
 * 64x16 (POT) soft tactical Brawl-Stars style ground aim guide beam texture.
 * Monochrome white+alpha so renderer can cleanly tint snow-white (aim) or warm amber-gold (firing).
 */
function buildAimGuideBeamTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 16, factory);
  ctx.clearRect(0, 0, 64, 16);

  // Soft translucent corridor backdrop with gentle start/end fade
  for (let x = 0; x < 64; x++) {
    const u = x / 63;
    const edgeFade = Math.min(1, u / 0.14) * Math.min(1, (1 - u) / 0.12);
    for (let y = 0; y < 16; y++) {
      const dy = Math.abs(y + 0.5 - 8) / 8;
      const radial = Math.max(0, 1 - dy);
      const baseAlpha = Math.pow(radial, 1.9) * 0.28 * edgeFade;
      if (baseAlpha > 0.015) {
        ctx.fillStyle = `rgba(255, 255, 255, ${baseAlpha.toFixed(3)})`;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Crisp segmented tactical center dashes (x: 4..52)
  const dashes: ReadonlyArray<readonly [number, number]> = [
    [4, 7],
    [15, 7],
    [26, 7],
    [37, 7],
    [48, 6],
  ];
  for (let i = 0; i < dashes.length; i++) {
    const [dx, dw] = dashes[i]!;
    const alpha = 0.72 + (i / dashes.length) * 0.22;
    ctx.fillStyle = `rgba(255, 255, 255, ${(alpha * 0.42).toFixed(3)})`;
    ctx.fillRect(dx - 1, 5, dw + 2, 6);
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
    ctx.fillRect(dx, 6, dw, 4);
  }

  // Clean forward chevron arrowhead at tip (x: 56..62)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fillRect(55, 3, 2, 2);
  ctx.fillRect(57, 5, 2, 2);
  ctx.fillRect(59, 7, 3, 2);
  ctx.fillRect(57, 9, 2, 2);
  ctx.fillRect(55, 11, 2, 2);

  return configurePixelTexture(c, false, true);
}

/**
 * 64x64 (POT) orange-red tactical diamond auto-aim lock reticle rendered under locked enemy.
 */
function buildLockReticleTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  ctx.clearRect(0, 0, 64, 64);

  // Pixel-sharp rotated diamond ring (Manhattan distance |x-31.5| + |y-31.5|)
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const dx = Math.abs(x + 0.5 - 32);
      const dy = Math.abs(y + 0.5 - 32);
      const manhattan = dx + dy;

      // Soft outer crimson-orange tactical glow around diamond
      if (manhattan >= 20.5 && manhattan <= 29.5) {
        const distFromRing = Math.abs(manhattan - 25.0);
        if (distFromRing < 4.5) {
          const glowA = Math.pow(1 - distFromRing / 4.5, 1.8) * 0.34;
          ctx.fillStyle = `rgba(255, 72, 34, ${glowA.toFixed(3)})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }

      // Crisp main diamond frame (thickness ~3px, slightly notched at side midpoints for tactical look)
      const nearCorner = dx < 8.5 || dy < 8.5;
      const inOuterDiamond = manhattan >= 23.2 && manhattan <= 26.8;
      const inInnerAccent = manhattan >= 19.6 && manhattan <= 21.0 && nearCorner;

      if (inOuterDiamond) {
        // Leave subtle 4px gap at exact diagonal midpoints (dx ≈ dy) so 4 corner brackets pop
        const diagDiff = Math.abs(dx - dy);
        if (diagDiff > 2.2) {
          ctx.fillStyle = nearCorner ? '#FF3E24' : '#FF6434';
          ctx.fillRect(x, y, 1, 1);
        }
      } else if (inInnerAccent) {
        ctx.fillStyle = '#FFAD42';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // 4 cardinal inward-pointing tactical lock pips at diamond tips
  ctx.fillStyle = '#FFD26A';
  // Top tip
  ctx.fillRect(30, 4, 4, 6);
  ctx.fillRect(31, 10, 2, 3);
  // Bottom tip
  ctx.fillRect(30, 54, 4, 6);
  ctx.fillRect(31, 51, 2, 3);
  // Left tip
  ctx.fillRect(4, 30, 6, 4);
  ctx.fillRect(10, 31, 3, 2);
  // Right tip
  ctx.fillRect(54, 30, 6, 4);
  ctx.fillRect(51, 31, 3, 2);

  return configurePixelTexture(c, false, true);
}

/**
 * 16x16 (POT) high-contrast crisp pixel scorch-ring bullet hole decal for wall/container impacts (T-P0-4).
 */
function buildBulletHoleTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(16, 16, factory);
  ctx.clearRect(0, 0, 16, 16);
  // Outer charred brown scorch halo
  ctx.fillStyle = 'rgba(54, 34, 22, 0.62)';
  ctx.fillRect(3, 2, 10, 12);
  ctx.fillRect(2, 3, 12, 10);
  // Chipped pale concrete/metal crater lip (makes dark core pop on dark walls too)
  ctx.fillStyle = 'rgba(176, 160, 138, 0.80)';
  ctx.fillRect(4, 3, 8, 10);
  ctx.fillRect(3, 4, 10, 8);
  // Secondary dark scorch bevel
  ctx.fillStyle = '#3A2820';
  ctx.fillRect(5, 4, 6, 8);
  ctx.fillRect(4, 5, 8, 6);
  // Deep pitch-black bullet core with subtle pixel irregularity
  ctx.fillStyle = '#110D0F';
  ctx.fillRect(5, 5, 6, 6);
  ctx.fillRect(6, 4, 4, 8);
  ctx.fillRect(4, 6, 8, 4);
  return configurePixelTexture(c, false, true);
}

/**
 * 32x32 (POT) soft pixel-rounded smoke puff alpha texture for extraction green flares (T-P0-2).
 * Eliminates harsh solid opaque cyan/white mosaic ice-cubes.
 */
function buildSmokePuffTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  ctx.clearRect(0, 0, 32, 32);
  // Quantized 2px pixel-stepped radial soft puff for miniature pixel-art harmony
  for (let y = 0; y < 32; y += 2) {
    for (let x = 0; x < 32; x += 2) {
      const dx = (x + 1 - 16) / 14.5;
      const dy = (y + 1 - 16) / 14.5;
      const d = Math.hypot(dx, dy);
      if (d >= 1.0) continue;
      // Organic billowy pixel edge modulation
      const edgeWobble = Math.sin(Math.atan2(dy, dx) * 5 + 0.6) * 0.08;
      const r = d + edgeWobble;
      if (r >= 0.98) continue;
      const falloff = Math.pow(Math.max(0, 1 - r), 1.65);
      const alpha = Math.min(0.95, falloff * 1.05);
      const hi = falloff > 0.55 ? 255 : falloff > 0.28 ? 232 : 206;
      ctx.fillStyle = `rgba(${hi}, 255, ${Math.round(hi * 0.94)}, ${alpha.toFixed(3)})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return configurePixelTexture(c, false, true);
}

/**
 * 64x64 (POT) soft glowing extraction disc with breathing emerald halo gradient (T-P0-2).
 */
function buildExtractGlowTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  ctx.clearRect(0, 0, 64, 64);
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  grad.addColorStop(0.0, 'rgba(110, 245, 165, 0.14)');
  grad.addColorStop(0.58, 'rgba(72, 224, 134, 0.24)');
  grad.addColorStop(0.78, 'rgba(118, 252, 172, 0.56)');
  grad.addColorStop(0.87, 'rgba(148, 255, 192, 0.94)');
  grad.addColorStop(0.94, 'rgba(92, 240, 152, 0.82)');
  grad.addColorStop(1.0, 'rgba(60, 200, 118, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  return configurePixelTexture(c, false, true);
}

/**
 * 32x32 (POT) pale sky-blue diagonal-glint pixel mirror surface for Hideout Old Wooden Mirror (T-P1-4).
 */
function buildMirrorGlassTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(32, 32, factory);
  // Subtle warm-dusk pale sky reflection gradient
  for (let y = 0; y < 32; y++) {
    ctx.fillStyle = lerpHex('#A8D4E6', '#6F9DB4', y / 31);
    ctx.fillRect(0, y, 32, 1);
  }
  // Crisp pixel diagonal glass sheen bands
  ctx.fillStyle = '#D9F1FA';
  for (let i = 0; i < 28; i++) {
    ctx.fillRect(i, 26 - i, 3, 2);
    if (i < 20) {
      ctx.fillRect(i + 10, 28 - i, 2, 1);
    }
  }
  // Soft inner bevel frame shadow
  ctx.fillStyle = 'rgba(34, 48, 60, 0.38)';
  ctx.fillRect(0, 0, 32, 2);
  ctx.fillRect(0, 0, 2, 32);
  ctx.fillStyle = 'rgba(255, 246, 224, 0.35)';
  ctx.fillRect(0, 30, 32, 2);
  ctx.fillRect(30, 0, 2, 32);
  return configurePixelTexture(c, false, true);
}

/**
 * 64x64 (POT) alpha-tested see-through diamond chain-link fence texture for South Port.
 * Crisp steel diamond mesh with clean transparent openings (alphaTest: 0.5) so enemies & barrels behind are clearly readable!
 */
function buildChainFenceTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  ctx.clearRect(0, 0, 64, 64);

  // Diagonal criss-cross diamond wire strands (period = 16px => crisp readable diamonds at telephoto scale)
  for (let y = 3; y < 61; y++) {
    for (let x = 0; x < 64; x++) {
      const d1 = (x + y) % 16;
      const d2 = ((x - y) % 16 + 16) % 16;
      const onWire = d1 === 0 || d1 === 1 || d2 === 0 || d2 === 1;
      if (onWire) {
        const isKnot = d1 <= 1 && d2 <= 1;
        ctx.fillStyle = isKnot ? '#D2DEE8' : (d1 === 0 || d2 === 0) ? '#9AAAB8' : '#4E5B68';
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }

  // Top & bottom galvanized steel rail pipes
  ctx.fillStyle = '#434E59';
  ctx.fillRect(0, 0, 64, 4);
  ctx.fillRect(0, 60, 64, 4);
  ctx.fillStyle = '#B8C6D2';
  ctx.fillRect(0, 1, 64, 1);
  ctx.fillRect(0, 61, 64, 1);

  return configurePixelTexture(c, true, true);
}

/**
 * 64x64 (POT) weathered red-and-white desert gas station canopy roof & fascia texture.
 */
function buildFuelCanopyTexture(factory?: OffscreenCanvasFactory): CanvasTexture {
  const [c, ctx] = makeCanvas(64, 64, factory);
  // Warm weathered cream-white corrugated metal roof deck
  ctx.fillStyle = '#DBD1BE';
  ctx.fillRect(0, 0, 64, 64);

  for (let x = 0; x < 64; x += 8) {
    ctx.fillStyle = '#EDE4D2';
    ctx.fillRect(x + 1, 0, 2, 64);
    ctx.fillStyle = '#B8AC96';
    ctx.fillRect(x + 5, 0, 2, 64);
  }

  // Bold red & white desert fuel-station stripe bands along edges
  ctx.fillStyle = '#C43B2F';
  ctx.fillRect(0, 0, 64, 10);
  ctx.fillRect(0, 54, 64, 10);
  ctx.fillStyle = '#F2E9D8';
  ctx.fillRect(0, 10, 64, 4);
  ctx.fillRect(0, 50, 64, 4);
  ctx.fillStyle = '#8F271E';
  ctx.fillRect(0, 8, 64, 2);
  ctx.fillRect(0, 54, 64, 2);

  // Subtle desert dust & rust weathering spots
  for (let i = 0; i < 18; i++) {
    const px = Math.floor(hash2(i * 7, 307) * 58) + 2;
    const py = Math.floor(hash2(i * 11, 311) * 54) + 4;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(138, 72, 42, 0.35)' : 'rgba(180, 140, 92, 0.32)';
    ctx.fillRect(px, py, 3, 2);
  }

  return configurePixelTexture(c, true, true);
}

export function createPixelTextureBank(
  createOffscreenCanvas?: OffscreenCanvasFactory,
): PixelTextureBank {
  const containerYellow = buildContainerTexture(
    PALETTE.containerYellow,
    PALETTE.containerYellowHi,
    PALETTE.containerYellowLo,
    false,
    createOffscreenCanvas,
  );
  const containerRust = buildContainerTexture(
    PALETTE.containerRust,
    PALETTE.containerRustHi,
    PALETTE.containerRustLo,
    true,
    createOffscreenCanvas,
  );
  const busBody = buildBusBodyTexture(createOffscreenCanvas);
  const concreteWall = buildConcreteWallTexture(createOffscreenCanvas);
  const brickWall = buildBrickWallTexture(createOffscreenCanvas);
  const roofFelt = buildRoofFeltTexture(createOffscreenCanvas);
  const sandbag = buildSandbagTexture(createOffscreenCanvas);
  const cargoBox = buildCargoBoxTexture(createOffscreenCanvas);
  const pineFoliage = buildPineFoliageTexture(createOffscreenCanvas);
  const darkMetal = buildDarkMetalTexture(createOffscreenCanvas);
  const ironDoor = buildIronDoorTexture(createOffscreenCanvas);
  const chainFence = buildChainFenceTexture(createOffscreenCanvas);
  const fuelCanopy = buildFuelCanopyTexture(createOffscreenCanvas);
  const containerAtlas = buildContainerAtlas(createOffscreenCanvas);
  const containerNeutral = buildContainerNeutralTexture(createOffscreenCanvas);
  const staticWorldAtlas = buildStaticWorldAtlas(createOffscreenCanvas);
  const charPalette = buildCharPalette(createOffscreenCanvas);
  const grassBlade = buildGrassBladeTexture(createOffscreenCanvas);
  const contactShadow = buildContactShadowTexture(createOffscreenCanvas);
  const forestFloor = buildForestFloorTexture(createOffscreenCanvas);
  const harborWater = buildHarborWaterTexture(createOffscreenCanvas);
  const desertSand = buildDesertSandTexture(createOffscreenCanvas);
  const snowFloor = buildSnowFloorTexture(createOffscreenCanvas);
  const aimGuideBeam = buildAimGuideBeamTexture(createOffscreenCanvas);
  const lockReticle = buildLockReticleTexture(createOffscreenCanvas);
  const bulletHole = buildBulletHoleTexture(createOffscreenCanvas);
  const smokePuff = buildSmokePuffTexture(createOffscreenCanvas);
  const extractGlow = buildExtractGlowTexture(createOffscreenCanvas);
  const mirrorGlass = buildMirrorGlassTexture(createOffscreenCanvas);

  const all: CanvasTexture[] = [
    containerYellow,
    containerRust,
    busBody,
    concreteWall,
    brickWall,
    roofFelt,
    sandbag,
    cargoBox,
    pineFoliage,
    darkMetal,
    ironDoor,
    chainFence,
    fuelCanopy,
    containerAtlas,
    containerNeutral,
    staticWorldAtlas,
    charPalette,
    grassBlade,
    contactShadow,
    forestFloor,
    harborWater,
    desertSand,
    snowFloor,
    aimGuideBeam,
    lockReticle,
    bulletHole,
    smokePuff,
    extractGlow,
    mirrorGlass,
  ];

  return {
    containerYellow,
    containerRust,
    busBody,
    concreteWall,
    brickWall,
    roofFelt,
    sandbag,
    cargoBox,
    pineFoliage,
    darkMetal,
    ironDoor,
    chainFence,
    fuelCanopy,
    containerAtlas,
    containerNeutral,
    staticWorldAtlas,
    charPalette,
    grassBlade,
    contactShadow,
    forestFloor,
    harborWater,
    desertSand,
    snowFloor,
    aimGuideBeam,
    lockReticle,
    bulletHole,
    smokePuff,
    extractGlow,
    mirrorGlass,
    dispose() {
      for (let i = 0; i < all.length; i++) {
        all[i]!.dispose();
      }
    },
  };
}

/**
 * Generates the unified low-frequency pixel ground texture for the full map.
 * - Clean low-frequency olive grass, warm-gray asphalt (with soft dashed road markings),
 *   warm dirt trails, worn low-contrast indoor tiles.
 * - Zero high-frequency noisy checkerboards (prevents shimmer during diagonal movement).
 * - Bakes soft grounded AO contact shadows under every static obstacle & container!
 */
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function lerpHexToHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = Math.round(r1 + (r2 - r1) * u);
  const g = Math.round(g1 + (g2 - g1) * u);
  const b = Math.round(b1 + (b2 - b1) * u);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

function lerpHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const u = t < 0 ? 0 : t > 1 ? 1 : t;
  const r = Math.round(r1 + (r2 - r1) * u);
  const g = Math.round(g1 + (g2 - g1) * u);
  const b = Math.round(b1 + (b2 - b1) * u);
  return `rgb(${r},${g},${b})`;
}

function fillRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
}

function sampleSurfaceRgb(
  surface: GroundSurface,
  wx: number,
  wz: number,
  halfW: number,
  halfD: number,
  isHideout: boolean,
  mapId: MapId,
): [number, number, number] {
  const nBig = valueNoise2D(wx * 0.2, wz * 0.2);
  const nMed = valueNoise2D(wx * 0.65 + 17, wz * 0.65 - 11);
  const nFine = valueNoise2D(wx * 1.9 - 7, wz * 1.9 + 23);
  const blend = nBig * 0.64 + nMed * 0.28 + nFine * 0.08;

  // --- Universal Crystalline Glacial Ice Surface (slippery frozen pond / ice road on snow_outpost) ---
  if (surface === 'ice') {
    const sheen = Math.sin((wx * 0.72 - wz * 0.58) * 1.6 + nBig * 1.4) * 0.5 + 0.5;
    let r = 132 + blend * 28 + sheen * 22;
    let g = 192 + blend * 26 + sheen * 20;
    let b = 226 + blend * 18 + sheen * 14;
    // Crisp diagonal crystal specular band
    const glintBand = Math.abs(Math.sin(wx * 0.9 - wz * 0.9 + nBig * 0.8));
    if (glintBand > 0.93) {
      r += 34;
      g += 26;
      b += 16;
    }
    // Delicate pale-blue pressure fracture lines
    const crack = Math.abs(Math.sin(wx * 1.5 + wz * 1.15 + nMed * 2.8));
    if (crack < 0.045 && nBig > 0.35) {
      r += 22;
      g += 20;
      b += 14;
    }
    return [Math.min(238, r), Math.min(246, g), Math.min(252, b)];
  }

  // --- Theme 1: South Port (freight_yard) — Cool Blue-Gray Harbor Concrete & Wet Dock Asphalt ---
  if (mapId === 'freight_yard') {
    if (surface === 'grass') {
      // Cool blue-gray precast harbor concrete slabs with expansion joints (ZERO green grass!)
      const slabSize = 2.6;
      const sx = Math.floor((wx + halfW) / slabSize);
      const sz = Math.floor((wz + halfD) / slabSize);
      const fx = ((wx + halfW) % slabSize + slabSize) % slabSize;
      const fz = ((wz + halfD) % slabSize + slabSize) % slabSize;
      const onJoint = fx < 0.095 || fz < 0.095;
      if (onJoint) {
        return [96, 114, 132];
      }
      const slabTone = hash2(sx + 19, sz + 53);
      const r = 148 + (slabTone - 0.5) * 18 + (blend - 0.5) * 14;
      const g = 166 + (slabTone - 0.5) * 18 + (blend - 0.5) * 14;
      const b = 184 + (slabTone - 0.5) * 16 + (blend - 0.5) * 12;
      const bevel = fx < 0.2 || fz < 0.2 ? 6 : fx > slabSize - 0.18 || fz > slabSize - 0.18 ? -6 : 0;
      return [r + bevel, g + bevel, b + bevel];
    }
    if (surface === 'asphalt') {
      // Wet dark slate-blue harbor loading road
      let r = 68 + blend * 22;
      let g = 81 + blend * 24;
      let b = 95 + blend * 26;
      const wetTrack = Math.abs(Math.sin(wz * 0.9));
      if (wetTrack > 0.8 && nBig > 0.35) {
        r -= 8;
        g -= 7;
        b -= 4;
      }
      return [r, g, b];
    }
    if (surface === 'dirt') {
      // Damp blue-gray dockside gravel & container yard ballast
      let r = 104 + blend * 24;
      let g = 119 + blend * 24;
      let b = 134 + blend * 24;
      if (nFine > 0.72) {
        r += 8;
        g += 9;
        b += 10;
      }
      return [r, g, b];
    }
    // Harbor indoor guardhouse cool steel-concrete tiles
    const tileUnit = 1.5;
    const tx = Math.floor((wx + halfW) / tileUnit);
    const tz = Math.floor((wz + halfD) / tileUnit);
    const fx = ((wx + halfW) % tileUnit + tileUnit) % tileUnit;
    const fz = ((wz + halfD) % tileUnit + tileUnit) % tileUnit;
    if (fx < 0.08 || fz < 0.08) {
      return [82, 97, 112];
    }
    const base = ((tx + tz) & 1) === 0 ? [116, 132, 148] : [104, 120, 136];
    const shift = (blend - 0.5) * 10;
    return [base[0]! + shift, base[1]! + shift, base[2]! + shift];
  }

  // --- Theme 2: Desert Depot (desert_depot) — Scorching Golden Sand, Red-Earth Cracks & Weathered Tar ---
  if (mapId === 'desert_depot') {
    if (surface === 'grass') {
      // Sun-baked golden warm desert sand with wind ripples & terracotta dry-earth cracks (ZERO green!)
      const ripple = Math.sin(wx * 1.15 + wz * 0.72 + nBig * 2.2) * 0.5 + 0.5;
      const t = blend * 0.65 + ripple * 0.35;
      let r = 194 + t * 38;
      let g = 142 + t * 38;
      let b = 78 + t * 30;
      // Red-earth desiccated crack veins in dry patches
      const crackA = Math.abs(Math.sin(wx * 1.4 - wz * 1.1 + nMed * 3.1));
      const crackB = Math.abs(Math.cos(wx * 0.95 + wz * 1.55 - nBig * 2.7));
      if (nBig < 0.44 && (crackA < 0.065 || crackB < 0.055)) {
        r -= 42;
        g -= 38;
        b -= 26;
      }
      return [r, g, b];
    }
    if (surface === 'asphalt') {
      // Sun-weathered charred brown desert highway asphalt
      let r = 88 + blend * 24;
      let g = 71 + blend * 20;
      let b = 58 + blend * 16;
      const sandDrift = Math.abs(Math.sin(wx * 0.4 + wz * 0.9));
      if (sandDrift > 0.86 && nMed > 0.48) {
        // Blown dust film over desert highway
        r += 22;
        g += 15;
        b += 6;
      }
      return [r, g, b];
    }
    if (surface === 'dirt') {
      // Terracotta red-earth packed trail with dark ochre tire ruts
      let r = 158 + blend * 36;
      let g = 94 + blend * 26;
      let b = 55 + blend * 18;
      const rut = Math.sin((wx * 0.85 + wz * 0.45) * 2.3) * 0.5 + 0.5;
      if (rut > 0.76 && nMed > 0.38) {
        r -= 24;
        g -= 18;
        b -= 12;
      }
      return [r, g, b];
    }
    // Desert service station indoor warm sandstone-concrete floor
    const tileUnit = 1.5;
    const tx = Math.floor((wx + halfW) / tileUnit);
    const tz = Math.floor((wz + halfD) / tileUnit);
    const fx = ((wx + halfW) % tileUnit + tileUnit) % tileUnit;
    const fz = ((wz + halfD) % tileUnit + tileUnit) % tileUnit;
    if (fx < 0.08 || fz < 0.08) {
      return [108, 90, 74];
    }
    const base = ((tx + tz) & 1) === 0 ? [146, 126, 106] : [134, 115, 96];
    const shift = (blend - 0.5) * 10;
    return [base[0]! + shift, base[1]! + shift, base[2]! + shift];
  }

  // --- Theme 3: Snow Outpost (snow_outpost) — Polar Soft Ice-Blue Snowfield & Muddy Snow Ruts ---
  if (mapId === 'snow_outpost') {
    if (surface === 'grass') {
      // Soft cool white / pale ice-blue layered snowfield (NEVER blinding pure 255 white!)
      const drift = Math.sin(wx * 0.55 - wz * 0.42 + nBig * 1.8) * 0.5 + 0.5;
      const t = blend * 0.62 + drift * 0.38;
      let r = 180 + t * 38;
      let g = 198 + t * 34;
      let b = 216 + t * 28;
      // Subtle icy hollow blue shadow pockets for crisp readable miniature depth
      if (nMed < 0.28) {
        r -= 16;
        g -= 12;
        b -= 6;
      } else if (nFine > 0.76) {
        r += 6;
        g += 7;
        b += 6;
      }
      return [Math.min(228, r), Math.min(238, g), Math.min(246, b)];
    }
    if (surface === 'asphalt') {
      // Frosted cold blue-gray cleared outpost road with icy slush sheen
      let r = 102 + blend * 26;
      let g = 117 + blend * 28;
      let b = 132 + blend * 28;
      const frostEdge = Math.abs(Math.sin(wz * 0.85));
      if (frostEdge > 0.82 && nMed > 0.45) {
        r += 24;
        g += 28;
        b += 32;
      }
      return [r, g, b];
    }
    if (surface === 'dirt') {
      // Deep brown muddy-snow vehicle ruts & trampled winter paths
      const rut = Math.sin((wx * 0.9 + wz * 0.4) * 2.4) * 0.5 + 0.5;
      if (rut > 0.66) {
        // Dark thawed mud-snow rut
        return [102 + blend * 22, 88 + blend * 20, 78 + blend * 18];
      }
      // Trampled dirty-slush & compacted snow border
      return [148 + blend * 28, 152 + blend * 28, 158 + blend * 26];
    }
    // Snow outpost indoor cold slate floor tiles
    const tileUnit = 1.5;
    const tx = Math.floor((wx + halfW) / tileUnit);
    const tz = Math.floor((wz + halfD) / tileUnit);
    const fx = ((wx + halfW) % tileUnit + tileUnit) % tileUnit;
    const fz = ((wz + halfD) % tileUnit + tileUnit) % tileUnit;
    if (fx < 0.08 || fz < 0.08) {
      return [92, 106, 120];
    }
    const base = ((tx + tz) & 1) === 0 ? [126, 140, 154] : [114, 128, 142];
    const shift = (blend - 0.5) * 10;
    return [base[0]! + shift, base[1]! + shift, base[2]! + shift];
  }

  // --- Default Theme: Bus Alley & Hideout Yard (Warm Dusk Olive Meadow + Warm Asphalt) ---
  if (surface === 'grass') {
    const [r1, g1, b1] = hexToRgb(blend < 0.5 ? PALETTE.grassDark : PALETTE.grassBase);
    const [r2, g2, b2] = hexToRgb(blend < 0.5 ? PALETTE.grassBase : PALETTE.grassLight);
    const t = blend < 0.5 ? blend * 2 : (blend - 0.5) * 2;
    let r = r1 + (r2 - r1) * t;
    let g = g1 + (g2 - g1) * t;
    let b = b1 + (b2 - b1) * t;
    // Subtle pixel clover/moss clusters & warm autumn leaf specks
    if (nFine > 0.72) {
      r += 7;
      g += 10;
      b += 3;
    } else if (nMed < 0.28) {
      r -= 6;
      g -= 7;
      b -= 4;
    }
    return [r, g, b];
  }

  if (surface === 'dirt') {
    const [r1, g1, b1] = hexToRgb(blend < 0.5 ? PALETTE.dirtDark : PALETTE.dirtBase);
    const [r2, g2, b2] = hexToRgb(blend < 0.5 ? PALETTE.dirtBase : PALETTE.dirtLight);
    const t = blend < 0.5 ? blend * 2 : (blend - 0.5) * 2;
    let r = r1 + (r2 - r1) * t;
    let g = g1 + (g2 - g1) * t;
    let b = b1 + (b2 - b1) * t;
    // Soft compacted wheel ruts & earth grain
    const rut = Math.sin((wx * 0.85 + wz * 0.35) * 2.2) * 0.5 + 0.5;
    if (rut > 0.78 && nMed > 0.42) {
      r -= 10;
      g -= 9;
      b -= 6;
    }
    return [r, g, b];
  }

  if (surface === 'asphalt') {
    if (isHideout) {
      // Hideout warm slate flagstones with staggered mortar seams (T-P1-1/3, eliminates "4 flat tofu blocks")
      const slabW = 1.15;
      const slabD = 0.82;
      const row = Math.floor((wz + halfD) / slabD);
      const stagger = (row & 1) * (slabW * 0.5);
      const gx = (wx + halfW + stagger) / slabW;
      const gz = (wz + halfD) / slabD;
      const col = Math.floor(gx);
      const fx = gx - col;
      const fz = gz - row;
      const onMortar = fx < 0.065 || fx > 0.935 || fz < 0.085 || fz > 0.915;
      const tileTone = hash2(col + 31, row + 73);
      if (onMortar) {
        return [92, 86, 76]; // Warm dusty mortar groove
      }
      const baseR = 122 + (tileTone - 0.5) * 18 + (blend - 0.5) * 10;
      const baseG = 121 + (tileTone - 0.5) * 16 + (blend - 0.5) * 9;
      const baseB = 113 + (tileTone - 0.5) * 14 + (blend - 0.5) * 8;
      // Subtle top-left bevel sunlit edge on each flagstone
      const bevel = fx < 0.14 || fz < 0.17 ? 6 : fx > 0.86 || fz > 0.83 ? -5 : 0;
      return [baseR + bevel, baseG + bevel, baseB + bevel * 0.8];
    }

    const [r1, g1, b1] = hexToRgb(blend < 0.5 ? PALETTE.asphaltDark : PALETTE.asphaltBase);
    const [r2, g2, b2] = hexToRgb(blend < 0.5 ? PALETTE.asphaltBase : PALETTE.asphaltLight);
    const t = blend < 0.5 ? blend * 2 : (blend - 0.5) * 2;
    let r = r1 + (r2 - r1) * t;
    let g = g1 + (g2 - g1) * t;
    let b = b1 + (b2 - b1) * t;
    // Subtle dark twin tire-wear tracks along road lanes
    const laneWave = Math.abs(Math.sin(wz * 0.95));
    if (laneWave > 0.82 && nBig > 0.35) {
      r -= 7;
      g -= 7;
      b -= 6;
    }
    return [r, g, b];
  }

  // Indoor concrete/workshop timber-slate floor tiles (gentle contrast)
  const tileUnit = isHideout ? 1.05 : 1.5;
  const tx = Math.floor((wx + halfW) / tileUnit);
  const tz = Math.floor((wz + halfD) / tileUnit);
  const fx = ((wx + halfW) % tileUnit + tileUnit) % tileUnit;
  const fz = ((wz + halfD) % tileUnit + tileUnit) % tileUnit;
  const onSeam = fx < 0.075 || fz < 0.075;
  if (onSeam) {
    return isHideout ? [102, 92, 80] : hexToRgb(PALETTE.indoorLine);
  }
  const [br, bg, bb] = isHideout
    ? ((tx + tz) & 1) === 0
      ? [136, 126, 112]
      : [126, 117, 104]
    : hexToRgb(((tx + tz) & 1) === 0 ? PALETTE.indoorBase : PALETTE.indoorDark);
  const shift = (blend - 0.5) * 10;
  return [br + shift, bg + shift, bb + shift];
}

export function createGroundMapTexture(
  map: MapDef,
  createOffscreenCanvas?: OffscreenCanvasFactory,
): CanvasTexture {
  // Strictly Power-of-Two (POT) dimensions for anti-flicker mipmaps & WeChat WebGL compliance:
  // Hideout yard => 512x512, Bus Alley / Freight Yard raid => 1024x1024
  const isHideout = map.mode === 'hideout';
  const mapId = map.id;
  const isCoolBiome = mapId === 'freight_yard' || mapId === 'snow_outpost';
  const aoRgb = isCoolBiome ? '14, 22, 34' : '22, 14, 9';
  const texW = isHideout ? 512 : 1024;
  const texH = isHideout ? 512 : 1024;
  const [canvas, ctx] = makeCanvas(texW, texH, createOffscreenCanvas);

  const halfW = map.width * 0.5;
  const halfD = map.depth * 0.5;
  const pxPerMeterX = texW / Math.max(1, map.width);
  const pxPerMeterZ = texH / Math.max(1, map.depth);
  const unitPx = Math.min(pxPerMeterX, pxPerMeterZ);

  // Hand-painted low-frequency pixel ground with organic boundary feathering (T-P1-1)
  const step = isHideout ? 2 : 4;
  const featherDist = isHideout ? 0.36 : 0.55;

  for (let py = 0; py < texH; py += step) {
    const wz = -halfD + ((py + step * 0.5) / texH) * map.depth;
    for (let px = 0; px < texW; px += step) {
      const wx = -halfW + ((px + step * 0.5) / texW) * map.width;

      // Subtle domain warp softens rigid rectangular surface borders between grass/dirt/asphalt
      const warpScale = mapId === 'freight_yard' ? 0.14 : isHideout ? 0.34 : 0.48;
      const warpX = (valueNoise2D(wx * 0.85 + 5.1, wz * 0.85 - 3.7) - 0.5) * warpScale;
      const warpZ = (valueNoise2D(wx * 0.85 - 13.3, wz * 0.85 + 9.2) - 0.5) * warpScale;
      const sCenter = map.getSurfaceAt(wx, wz);
      const sWarped = sCenter === 'indoor' ? 'indoor' : map.getSurfaceAt(wx + warpX, wz + warpZ);

      // 4-neighbor surface feathering eliminates harsh rectangular edges
      const sL = map.getSurfaceAt(wx - featherDist, wz);
      const sR = map.getSurfaceAt(wx + featherDist, wz);
      const sU = map.getSurfaceAt(wx, wz - featherDist);
      const sD = map.getSurfaceAt(wx, wz + featherDist);

      let [r, g, b] = sampleSurfaceRgb(sWarped, wx, wz, halfW, halfD, isHideout, mapId);
      if (sWarped !== 'indoor' && (sL !== sWarped || sR !== sWarped || sU !== sWarped || sD !== sWarped)) {
        let rr = r * 2;
        let gg = g * 2;
        let bb = b * 2;
        let weight = 2;
        const neighbors: GroundSurface[] = [sL, sR, sU, sD];
        for (let k = 0; k < 4; k++) {
          const ns = neighbors[k]!;
          if (ns !== 'indoor') {
            const [nr, ng, nb] = sampleSurfaceRgb(ns, wx, wz, halfW, halfD, isHideout, mapId);
            rr += nr;
            gg += ng;
            bb += nb;
            weight += 1;
          }
        }
        r = rr / weight;
        g = gg / weight;
        b = bb / weight;
      }

      const ri = Math.max(0, Math.min(255, Math.round(r)));
      const gi = Math.max(0, Math.min(255, Math.round(g)));
      const bi = Math.max(0, Math.min(255, Math.round(b)));
      ctx.fillStyle = `rgb(${ri},${gi},${bi})`;
      ctx.fillRect(px, py, step, step);

      // Low-frequency hand-painted micro details per biome & surface (anti-shimmer)
      const hCell = hash2(px >> 2, py >> 2);
      if (mapId === 'freight_yard') {
        if (sWarped === 'grass') {
          if (hCell > 0.955) {
            // Cool steel drainage grate / bolt dot on harbor concrete slab
            ctx.fillStyle = '#6C8092';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          } else if (hCell < 0.035) {
            // Salt-spray pale concrete mineral speck
            ctx.fillStyle = '#BDD0DE';
            ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
          }
        } else if (sWarped === 'asphalt') {
          if (hCell > 0.945) {
            // Wet dock sheen pebble
            ctx.fillStyle = '#647789';
            ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
          }
        }
      } else if (mapId === 'desert_depot') {
        if (sWarped === 'grass') {
          if (hCell > 0.93) {
            // Sun-bleached pale sandstone grain
            ctx.fillStyle = '#E8BE7D';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          } else if (hCell < 0.05) {
            // Red-earth sandstone pebble
            ctx.fillStyle = '#92512B';
            ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
          }
        } else if (sWarped === 'dirt') {
          if (hCell > 0.92) {
            ctx.fillStyle = '#CA8550';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          } else if (hCell < 0.055) {
            ctx.fillStyle = '#733B1F';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          }
        } else if (sWarped === 'asphalt') {
          if (hCell > 0.94) {
            // Wind-blown golden dust grain on desert tar
            ctx.fillStyle = '#9C7C58';
            ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
          } else if (hCell < 0.04) {
            ctx.fillStyle = '#3C2F26';
            ctx.fillRect(px, py, step + 2, Math.max(2, step >> 1));
          }
        }
      } else if (mapId === 'snow_outpost') {
        if (sWarped === 'ice') {
          if (hCell > 0.92) {
            // Crisp crystalline ice-sheet specular highlight glint
            ctx.fillStyle = '#EBF8FF';
            ctx.fillRect(px, py, step + 2, Math.max(2, step >> 1));
          } else if (hCell < 0.05) {
            // Deep glacier teal-blue sub-surface pocket
            ctx.fillStyle = '#6FAAC8';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          }
        } else if (sWarped === 'grass') {
          if (hCell > 0.95) {
            // Soft cool snow crystal crest (capped below glaring white)
            ctx.fillStyle = '#E2EEF6';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          } else if (hCell < 0.045) {
            // Pale ice-blue wind hollow
            ctx.fillStyle = '#9AB5CC';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          }
        } else if (sWarped === 'dirt') {
          if (hCell > 0.91) {
            ctx.fillStyle = '#C4D4E0';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          } else if (hCell < 0.06) {
            ctx.fillStyle = '#5B4C41';
            ctx.fillRect(px, py, step, Math.max(2, step >> 1));
          }
        }
      } else if (sWarped === 'grass') {
        if (hCell > 0.935) {
          // Warm sunlit pixel grass tuft highlight
          ctx.fillStyle = '#6E884B';
          ctx.fillRect(px, py, step, Math.max(2, step >> 1));
        } else if (hCell < 0.045) {
          // Tiny fallen autumn leaf / dried twig dot
          ctx.fillStyle = '#7A6240';
          ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
        }
      } else if (sWarped === 'dirt') {
        if (hCell > 0.91) {
          // Pale warm gravel pebble
          ctx.fillStyle = '#B59B74';
          ctx.fillRect(px, py, step, Math.max(2, step >> 1));
        } else if (hCell < 0.055) {
          // Dark earth clod
          ctx.fillStyle = '#70583A';
          ctx.fillRect(px, py, step, Math.max(2, step >> 1));
        }
      } else if (sWarped === 'asphalt' && !isHideout) {
        if (hCell > 0.94) {
          // Aggregate speckle
          ctx.fillStyle = '#7F796F';
          ctx.fillRect(px, py, Math.max(2, step >> 1), Math.max(2, step >> 1));
        } else if (hCell < 0.04) {
          // Worn dark tar pit / micro crack segment
          ctx.fillStyle = '#4F4B44';
          ctx.fillRect(px, py, step + 2, Math.max(2, step >> 1));
        }
      }
    }
  }

  // Biome-specific tactical road markings, hazard stripes & surface landmarks (raid maps)
  if (!isHideout) {
    if (mapId === 'freight_yard') {
      // 1. High-visibility yellow/black diagonal harbor safety hazard border along dock perimeter
      const marginPxX = Math.max(10, Math.round(1.25 * pxPerMeterX));
      const marginPxZ = Math.max(10, Math.round(1.25 * pxPerMeterZ));
      const bandThick = Math.max(8, Math.round(0.68 * unitPx));
      const drawHazardBand = (bx: number, by: number, bw: number, bh: number): void => {
        ctx.fillStyle = '#EBB938';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = '#232B34';
        const cell = 4;
        for (let y = by; y < by + bh; y += cell) {
          for (let x = bx; x < bx + bw; x += cell) {
            if (((x + y) >> 3) % 2 === 0) {
              ctx.fillRect(x, y, Math.min(cell, bx + bw - x), Math.min(cell, by + bh - y));
            }
          }
        }
      };
      drawHazardBand(marginPxX, marginPxZ, texW - marginPxX * 2, bandThick);
      drawHazardBand(marginPxX, texH - marginPxZ - bandThick, texW - marginPxX * 2, bandThick);
      drawHazardBand(marginPxX, marginPxZ + bandThick, bandThick, texH - (marginPxZ + bandThick) * 2);
      drawHazardBand(
        texW - marginPxX - bandThick,
        marginPxZ + bandThick,
        bandThick,
        texH - (marginPxZ + bandThick) * 2,
      );

      // 2. Yellow/black loading dock warning edge along asphalt-to-concrete transitions
      const stripeCell = 6;
      for (let py = marginPxZ + bandThick + 8; py < texH - marginPxZ - bandThick - 8; py += stripeCell) {
        const wz = -halfD + (py / texH) * map.depth;
        for (let px = marginPxX + bandThick + 8; px < texW - marginPxX - bandThick - 8; px += stripeCell) {
          const wx = -halfW + (px / texW) * map.width;
          if (map.getSurfaceAt(wx, wz) !== 'asphalt') continue;
          const edgeN = map.getSurfaceAt(wx, wz - 0.85) === 'grass';
          const edgeS = map.getSurfaceAt(wx, wz + 0.85) === 'grass';
          const edgeW = map.getSurfaceAt(wx - 0.85, wz) === 'grass';
          const edgeE = map.getSurfaceAt(wx + 0.85, wz) === 'grass';
          if (edgeN || edgeS || edgeW || edgeE) {
            ctx.fillStyle = ((px + py) >> 3) % 2 === 0 ? '#E8B838' : '#232B34';
            ctx.fillRect(px, py, stripeCell, stripeCell);
          }
        }
      }

      // 3. Port berth stencil markings & white dashed freight lane lines
      for (let wx = -halfW + 4; wx < halfW - 4; wx += 4.2) {
        for (let wz = -halfD + 4; wz < halfD - 4; wz += 6.0) {
          const s = map.getSurfaceAt(wx, wz);
          if (s === 'asphalt' && map.getSurfaceAt(wx + 1.6, wz) === 'asphalt') {
            const px = Math.round(((wx + halfW) / map.width) * texW);
            const py = Math.round(((wz + halfD) / map.depth) * texH);
            ctx.fillStyle = 'rgba(224, 236, 248, 0.48)';
            ctx.fillRect(px, py, Math.round(1.6 * pxPerMeterX), Math.max(3, Math.round(0.2 * pxPerMeterZ)));
          } else if (
            s === 'grass' &&
            hash2(Math.round(wx), Math.round(wz)) > 0.72 &&
            map.getSurfaceAt(wx + 1.6, wz + 1.2) === 'grass'
          ) {
            // Subtle port bay corner bracket & stencil bar on concrete slabs
            const px = Math.round(((wx + halfW) / map.width) * texW);
            const py = Math.round(((wz + halfD) / map.depth) * texH);
            ctx.fillStyle = 'rgba(232, 188, 66, 0.42)';
            ctx.fillRect(px, py, Math.round(1.2 * pxPerMeterX), 3);
            ctx.fillRect(px, py, 3, Math.round(0.8 * pxPerMeterZ));
            ctx.fillStyle = 'rgba(220, 234, 246, 0.36)';
            ctx.fillRect(px + 6, py + 6, 8, 3);
            ctx.fillRect(px + 16, py + 6, 4, 3);
          }
        }
      }
    } else if (mapId === 'desert_depot') {
      // 1. Sun-cracked charred desert asphalt fissures
      ctx.fillStyle = 'rgba(42, 30, 22, 0.50)';
      for (let i = 0; i < 42; i++) {
        const wx = -halfW + 3 + hash2(i * 3, 211) * (map.width - 6);
        const wz = -halfD + 3 + hash2(i * 5, 223) * (map.depth - 6);
        if (map.getSurfaceAt(wx, wz) !== 'asphalt') continue;
        let cx = Math.round(((wx + halfW) / map.width) * texW);
        let cy = Math.round(((wz + halfD) / map.depth) * texH);
        const segs = 4 + Math.floor(hash2(i, 239) * 5);
        for (let s = 0; s < segs; s++) {
          ctx.fillRect(cx, cy, 4, 2);
          cx += Math.round((hash2(i + s, 251) - 0.35) * 8);
          cy += Math.round((hash2(i + s, 263) - 0.5) * 6);
        }
      }

      // 2. Warm amber-gold desert highway center dashes
      for (let wx = -halfW + 3; wx < halfW - 3; wx += 3.8) {
        const candidateZs = [-16.0, -9.0, -4.0, 0.0, 4.0, 9.0, 16.0];
        for (let k = 0; k < candidateZs.length; k++) {
          const wz = candidateZs[k]!;
          if (Math.abs(wz) > halfD - 2.5) continue;
          if (
            map.getSurfaceAt(wx, wz) === 'asphalt' &&
            map.getSurfaceAt(wx + 1.5, wz) === 'asphalt' &&
            map.getSurfaceAt(wx, wz - 1.2) === 'asphalt' &&
            map.getSurfaceAt(wx, wz + 1.2) === 'asphalt'
          ) {
            const px = Math.round(((wx + halfW) / map.width) * texW);
            const py = Math.round(((wz + halfD) / map.depth) * texH);
            const wPx = Math.round(1.55 * pxPerMeterX);
            const hPx = Math.max(3, Math.round(0.22 * pxPerMeterZ));
            ctx.fillStyle = 'rgba(244, 186, 68, 0.54)';
            ctx.fillRect(px, py, wPx, hPx);
          }
        }
      }
    } else if (mapId === 'snow_outpost') {
      // 1. Subtle wind-swept pale snowdrift streaks & muddy tire ruts on cleared outpost roads
      for (let i = 0; i < 48; i++) {
        const wx = -halfW + 3 + hash2(i * 3, 271) * (map.width - 6);
        const wz = -halfD + 3 + hash2(i * 5, 277) * (map.depth - 6);
        const s = map.getSurfaceAt(wx, wz);
        const cx = Math.round(((wx + halfW) / map.width) * texW);
        const cy = Math.round(((wz + halfD) / map.depth) * texH);
        if (s === 'grass') {
          // Soft icy blue-white snowdrift ridge line
          ctx.fillStyle = 'rgba(156, 184, 208, 0.34)';
          ctx.fillRect(cx, cy, Math.round(2.4 * pxPerMeterX), 3);
          ctx.fillStyle = 'rgba(228, 238, 246, 0.36)';
          ctx.fillRect(cx + 2, cy - 3, Math.round(2.0 * pxPerMeterX), 3);
        } else if (s === 'asphalt' || s === 'dirt') {
          // Dark brown muddy-snow vehicle track bars
          ctx.fillStyle = 'rgba(92, 76, 64, 0.38)';
          ctx.fillRect(cx, cy, Math.round(2.2 * pxPerMeterX), 3);
          ctx.fillRect(cx + 4, cy + Math.max(5, Math.round(0.75 * pxPerMeterZ)), Math.round(2.2 * pxPerMeterX), 3);
        }
      }
    } else {
      // Bus Alley: weathered warm-gray asphalt cracks & worn pale dashed road markings (FINAL PASS preserved!)
      ctx.fillStyle = 'rgba(58, 54, 48, 0.45)';
      for (let i = 0; i < 36; i++) {
        const wx = -halfW + 3 + hash2(i * 3, 211) * (map.width - 6);
        const wz = -halfD + 3 + hash2(i * 5, 223) * (map.depth - 6);
        if (map.getSurfaceAt(wx, wz) !== 'asphalt') continue;
        let cx = Math.round(((wx + halfW) / map.width) * texW);
        let cy = Math.round(((wz + halfD) / map.depth) * texH);
        const segs = 4 + Math.floor(hash2(i, 239) * 5);
        for (let s = 0; s < segs; s++) {
          ctx.fillRect(cx, cy, 4, 2);
          cx += Math.round((hash2(i + s, 251) - 0.35) * 8);
          cy += Math.round((hash2(i + s, 263) - 0.5) * 6);
        }
      }

      for (let wx = -halfW + 3; wx < halfW - 3; wx += 3.6) {
        const candidateZs = [-16.0, -9.0, -5.5, 0.0, 2.5, 9.0, 11.5, 16.0];
        for (let k = 0; k < candidateZs.length; k++) {
          const wz = candidateZs[k]!;
          if (Math.abs(wz) > halfD - 2.5) continue;
          if (
            map.getSurfaceAt(wx, wz) === 'asphalt' &&
            map.getSurfaceAt(wx + 1.4, wz) === 'asphalt' &&
            map.getSurfaceAt(wx, wz - 1.35) === 'asphalt' &&
            map.getSurfaceAt(wx, wz + 1.35) === 'asphalt'
          ) {
            const px = Math.round(((wx + halfW) / map.width) * texW);
            const py = Math.round(((wz + halfD) / map.depth) * texH);
            const wPx = Math.round(1.45 * pxPerMeterX);
            const hPx = Math.max(3, Math.round(0.2 * pxPerMeterZ));
            ctx.fillStyle = 'rgba(208, 200, 182, 0.40)';
            ctx.fillRect(px, py, wPx, hPx);
            if (hash2(px, py) > 0.45) {
              ctx.fillStyle = PALETTE.asphaltBase;
              ctx.fillRect(px + Math.round(wPx * 0.4), py, Math.max(3, Math.round(wPx * 0.16)), hPx);
            }
          }
        }
      }
    }
  }

  // Bake 4-layer rounded feathered biome-matched AO contact pressure beneath static obstacles (T-P1-2)
  for (let i = 0; i < map.obstacles.length; i++) {
    const o = map.obstacles[i]!;
    const cx = ((o.x + halfW) / map.width) * texW;
    const cy = ((o.z + halfD) / map.depth) * texH;
    const hw = (o.halfW / map.width) * texW;
    const hd = (o.halfD / map.depth) * texH;

    if (o.kind === 'pine_tree') {
      const rad = Math.max(hw, hd) * 1.85;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.10, cx, cy, rad);
      g.addColorStop(0, `rgba(${aoRgb}, 0.62)`);
      g.addColorStop(0.55, `rgba(${aoRgb}, 0.30)`);
      g.addColorStop(1, `rgba(${aoRgb}, 0.0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === 'campfire') {
      // Warm orange-amber baked snow campfire glow pool + dark charred pit center (0 PointLights!)
      const glowRad = Math.max(hw, hd) * 4.2 + unitPx * 1.5;
      const fg = ctx.createRadialGradient(cx, cy, glowRad * 0.08, cx, cy, glowRad);
      fg.addColorStop(0, 'rgba(255, 168, 66, 0.52)');
      fg.addColorStop(0.42, 'rgba(255, 126, 46, 0.24)');
      fg.addColorStop(0.75, 'rgba(220, 92, 34, 0.08)');
      fg.addColorStop(1, 'rgba(200, 78, 28, 0.0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(cx, cy, glowRad, 0, Math.PI * 2);
      ctx.fill();

      const ashRad = Math.max(hw, hd) * 1.15;
      const ag = ctx.createRadialGradient(cx, cy, ashRad * 0.15, cx, cy, ashRad);
      ag.addColorStop(0, 'rgba(26, 20, 18, 0.78)');
      ag.addColorStop(0.7, 'rgba(42, 32, 26, 0.45)');
      ag.addColorStop(1, 'rgba(42, 32, 26, 0.0)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(cx, cy, ashRad, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === 'chain_fence') {
      // Lightweight subtle narrow shadow strip beneath see-through wire fence
      const pad = 0.22 * unitPx;
      ctx.fillStyle = `rgba(${aoRgb}, 0.24)`;
      fillRoundedRect(ctx, cx - hw - pad, cy - hd - pad, (hw + pad) * 2, (hd + pad) * 2, 2);
    } else {
      const isBus = o.kind === 'bus_teal';
      const maxPad = (isBus ? 0.78 : 0.48) * unitPx;
      const layers: ReadonlyArray<readonly [number, number]> = isBus
        ? [
            [maxPad * 1.0, 0.10],
            [maxPad * 0.72, 0.15],
            [maxPad * 0.44, 0.22],
            [maxPad * 0.18, 0.32],
          ]
        : [
            [maxPad * 1.0, 0.09],
            [maxPad * 0.68, 0.13],
            [maxPad * 0.38, 0.19],
            [maxPad * 0.16, 0.28],
          ];
      for (let li = 0; li < layers.length; li++) {
        const [pad, alpha] = layers[li]!;
        ctx.fillStyle = `rgba(${aoRgb}, ${alpha})`;
        fillRoundedRect(
          ctx,
          cx - hw - pad,
          cy - hd - pad,
          (hw + pad) * 2,
          (hd + pad) * 2,
          pad * 0.95 + 3,
        );
      }
      // Extra concentrated contact AO beneath all 4 bus tires
      if (isBus) {
        const alongX = o.halfW >= o.halfD;
        const len = (alongX ? o.halfW : o.halfD) * 2;
        const wid = (alongX ? o.halfD : o.halfW) * 2;
        const axles = [-len * 0.31, len * 0.31];
        const sides = [-wid * 0.42, wid * 0.42];
        for (let a = 0; a < 2; a++) {
          for (let s = 0; s < 2; s++) {
            const wx = alongX ? o.x + axles[a]! : o.x + sides[s]!;
            const wz = alongX ? o.z + sides[s]! : o.z + axles[a]!;
            const tx = ((wx + halfW) / map.width) * texW;
            const ty = ((wz + halfD) / map.depth) * texH;
            const rad = 0.65 * unitPx;
            const tg = ctx.createRadialGradient(tx, ty, rad * 0.12, tx, ty, rad);
            tg.addColorStop(0, `rgba(${aoRgb}, 0.52)`);
            tg.addColorStop(1, `rgba(${aoRgb}, 0.0)`);
            ctx.fillStyle = tg;
            ctx.beginPath();
            ctx.arc(tx, ty, rad, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  // Bake biome-matched ground pressure shadow under initial loot containers
  for (let i = 0; i < map.containers.length; i++) {
    const ct = map.containers[i]!;
    const cx = ((ct.x + halfW) / map.width) * texW;
    const cy = ((ct.z + halfD) / map.depth) * texH;
    const rad = Math.max(12, 0.86 * unitPx);
    const g = ctx.createRadialGradient(cx, cy, rad * 0.14, cx, cy, rad);
    g.addColorStop(0, `rgba(${aoRgb}, 0.56)`);
    g.addColorStop(0.55, `rgba(${aoRgb}, 0.28)`);
    g.addColorStop(1, `rgba(${aoRgb}, 0.0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hideout yard baked station shadows, corner prop AO & 0-PointLight warm dusk pools (T-P1-3)
  if (isHideout && map.stations.length > 0) {
    // Subtle warm sunset corner vignette & narrative corner prop ground AO (pallet / barrels / sandbags)
    const cornerProps: ReadonlyArray<readonly [number, number, number, number]> = [
      [-6.1, 3.9, 0.95, 0.72],
      [-6.0, -4.1, 0.85, 0.72],
      [6.1, 4.0, 0.92, 0.70],
    ];
    for (let i = 0; i < cornerProps.length; i++) {
      const [pxM, pzM, hwM, hdM] = cornerProps[i]!;
      if (Math.abs(pxM) > halfW - 0.5 || Math.abs(pzM) > halfD - 0.5) continue;
      const cx = ((pxM + halfW) / map.width) * texW;
      const cy = ((pzM + halfD) / map.depth) * texH;
      const sw = hwM * pxPerMeterX;
      const sh = hdM * pxPerMeterZ;
      for (let li = 0; li < 4; li++) {
        const pad = (4 - li) * unitPx * 0.12;
        ctx.fillStyle = `rgba(22, 14, 9, ${0.07 + li * 0.06})`;
        fillRoundedRect(ctx, cx - sw - pad, cy - sh - pad, (sw + pad) * 2, (sh + pad) * 2, pad + 5);
      }
    }

    for (let i = 0; i < map.stations.length; i++) {
      const st = map.stations[i]!;
      // Decoupled visual centers match buildHideoutStations(): stash sits NW (-1.2, -1.4), mirror sits east (+1.05, +0.15)
      const visX = st.kind === 'stash' ? st.x - 1.2 : st.kind === 'mirror' ? st.x + 1.05 : st.x;
      const visZ = st.kind === 'stash' ? st.z - 1.4 : st.kind === 'mirror' ? st.z + 0.15 : st.z;
      const cx = ((visX + halfW) / map.width) * texW;
      const cy = ((visZ + halfD) / map.depth) * texH;

      // 4-layer grounded warm-brown pressure shadow under station footprint
      const sw = (st.kind === 'deploy_gate' ? 1.55 : st.kind === 'mirror' ? 0.85 : 1.2) * pxPerMeterX;
      const sh = (st.kind === 'deploy_gate' ? 0.58 : st.kind === 'mirror' ? 0.65 : 0.78) * pxPerMeterZ;
      for (let li = 0; li < 4; li++) {
        const pad = (4 - li) * unitPx * 0.13;
        const alpha = 0.08 + li * 0.065;
        ctx.fillStyle = `rgba(22, 14, 9, ${alpha})`;
        fillRoundedRect(ctx, cx - sw - pad, cy - sh - pad, (sw + pad) * 2, (sh + pad) * 2, pad + 6);
      }

      if (st.kind === 'workbench') {
        // Expanded warm amber desk-lamp light pool in front of workbench (0 dynamic PointLights!)
        const lx = cx - unitPx * 0.25;
        const ly = cy + unitPx * 0.75;
        const rad = unitPx * 4.0;
        const g = ctx.createRadialGradient(lx, ly, rad * 0.06, lx, ly, rad);
        g.addColorStop(0, 'rgba(255, 198, 108, 0.42)');
        g.addColorStop(0.38, 'rgba(255, 162, 70, 0.22)');
        g.addColorStop(0.72, 'rgba(255, 142, 56, 0.08)');
        g.addColorStop(1, 'rgba(255, 138, 50, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, ly, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (st.kind === 'deploy_gate') {
        // Soft emerald porch beacon reflection spilling onto courtyard flagstones
        const gx = cx;
        const gy = cy + (st.z < 0 ? unitPx * 0.95 : -unitPx * 0.95);
        const rad = unitPx * 2.9;
        const g = ctx.createRadialGradient(gx, gy, rad * 0.06, gx, gy, rad);
        g.addColorStop(0, 'rgba(84, 236, 146, 0.34)');
        g.addColorStop(0.45, 'rgba(56, 200, 118, 0.15)');
        g.addColorStop(1, 'rgba(46, 178, 102, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (st.kind === 'mirror') {
        // Cozy woven wooden mat & soft sky-amber reflection beside Old Wooden Mirror
        const mx = ((st.x + halfW) / map.width) * texW;
        const my = ((st.z + halfD) / map.depth) * texH;
        const rad = unitPx * 1.9;
        const g = ctx.createRadialGradient(mx, my, rad * 0.1, mx, my, rad);
        g.addColorStop(0, 'rgba(210, 224, 236, 0.18)');
        g.addColorStop(0.55, 'rgba(235, 192, 126, 0.10)');
        g.addColorStop(1, 'rgba(235, 192, 126, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, rad, 0, Math.PI * 2);
        ctx.fill();
      } else if (st.kind === 'merchant') {
        // Warm golden-amber black-market stall lantern pool in SW corner
        const lx = cx + unitPx * 0.45;
        const ly = cy - unitPx * 0.45;
        const rad = unitPx * 3.1;
        const g = ctx.createRadialGradient(lx, ly, rad * 0.08, lx, ly, rad);
        g.addColorStop(0, 'rgba(255, 206, 98, 0.38)');
        g.addColorStop(0.45, 'rgba(232, 146, 58, 0.18)');
        g.addColorStop(1, 'rgba(210, 120, 44, 0.0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(lx, ly, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  return configurePixelTexture(canvas, false, true);
}

// ============================================================================
// Unified 24x24 Pixel Item Icons (same warm-dusk palette + 1px outline + top-left glint)
// ============================================================================

const ICON_DATA_URL_CACHE = new Map<string, string>();
const ICON_CANVAS_CACHE = new Map<string, OffscreenCanvasLike>();
const FALLBACK_1PX_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

const ICON_COLORS: Record<string, string> = {
  '.': '',
  'o': PALETTE.outline,
  'h': PALETTE.highlight,
  'w': '#F2ECE0',
  's': '#C5BEB0',
  'd': '#8A8377',
  'g': '#5E9B56',
  'G': '#3B6B38',
  'l': '#8FD076',
  'r': '#D44237',
  'R': '#942520',
  'p': '#F07568',
  'm': '#A4B0BD',
  'M': '#687380',
  'k': '#3B424B',
  'y': '#F2C146',
  'Y': '#C28A20',
  'z': '#FFF0A8',
  'b': '#D8B274',
  'B': '#A37C44',
  'c': '#48889E',
  'C': '#2E5B6B',
  't': '#5A6D4A',
  'T': '#3C4A31',
  'u': PALETTE.gunWood,
  'U': '#5F3A21',
  'f': PALETTE.packStrap,
  'e': PALETTE.helmetGreenHi,
  'n': '#355478',
  'N': '#22364F',
  'a': '#6D92BA',
  'q': '#C89238',
  'Q': '#8C5E18',
};

const ICON_GRIDS: Record<ItemKind, readonly string[]> = {
  cash: [
    '........................',
    '........................',
    '........................',
    '......oooooooooooo......',
    '.....ohllllllllllGo.....',
    '....ohlgGggggggggGGo....',
    '...ohlgGgwwwwwwggGGo....',
    '...olggGgwsswwgggGGo....',
    '...olggGgwyywwgggGGo....',
    '...olggGgwywwwgggGGo....',
    '...olggGgwyywwgggGGo....',
    '...olggGgwwwywgggGGo....',
    '...olggGgwyywwgggGGo....',
    '...olggGgwsswwgggGGo....',
    '...oGggGgwwwwwwggGGo....',
    '...oGggggggggggggGGo....',
    '...oGGGGGGGGGGGGGGGo....',
    '....ooooooooooooooo.....',
    '....oGgggggggggggGo.....',
    '.....ooooooooooooo......',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  bandage: [
    '........................',
    '........................',
    '........................',
    '.......oooooooooo.......',
    '......ohwwwwwwwwso......',
    '.....ohwwoooooowsso.....',
    '.....owwo.sss.owwso.....',
    '.....owwwooooowwwso.....',
    '.....owwwwwwwwwwwso.....',
    '.....owwswwwwwwssso.....',
    '.....owwwswwwwswwso.....',
    '.....owwwwswwswwwso.....',
    '.....owwwwwsswwwwso.....',
    '.....owwwrrwwwwwwso.....',
    '.....owwrrrwwwwwwso.....',
    '.....owwwrrwwwwwwso.....',
    '.....oswwwwwwwwwsso.....',
    '.....osssssssssssso.....',
    '......oooooooooooo......',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  medkit: [
    '........................',
    '........................',
    '........oooooooo........',
    '.......okmmmmmmko.......',
    '.......okko..okko.......',
    '....oooooooooooooooo....',
    '...ohppppppppppppppRo...',
    '...oprrrrrrrrrrrrrrRo...',
    '...orrrrrrwwwwrrrrrRo...',
    '...orrrrrrwhwwrrrrrRo...',
    '...orrrrwwwwwwwwrrrRo...',
    '...orrrrwhwwwwwwrrrRo...',
    '...orrrrwwwwwwwwrrrRo...',
    '...orrrrrrwwwwrrrrrRo...',
    '...orrrrrrwswwrrrrrRo...',
    '...orrrrrrrrrrrrrrrRo...',
    '...oRRRRRRRRRRRRRRRRo...',
    '...oRRRRRRRRRRRRRRRRo...',
    '....oooooooooooooooo....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  wrench: [
    '........................',
    '........................',
    '.............oooo.......',
    '............ohmmmo......',
    '...........ohmm..oo.....',
    '...........omm...mo.....',
    '...........ommm.mmo.....',
    '..........ohmmmmMmo.....',
    '.........ohmmmMMoo......',
    '........ohmmmMMo........',
    '.......ohmmmMMo.........',
    '......ohmmmMMo..........',
    '.....ohmmmMMo...........',
    '....ohmmmMMo............',
    '...ohmmmMMo.............',
    '..ohmmmMMo..............',
    '..ommMMMo...............',
    '..omM.mMo...............',
    '..omMMMo................',
    '...oooo.................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  nut: [
    '........................',
    '........................',
    '........................',
    '........oooooooo........',
    '.......ohmmmmmmMo.......',
    '......ohmmmmmmmmMo......',
    '.....ohmmmMMMMmmmMo.....',
    '....ohmmMMooooMMmmMo....',
    '....ommMMo....oMMmMo....',
    '....ommMo......oMmMo....',
    '....ommMo......oMmMo....',
    '....ommMo......oMmMo....',
    '....ommMMo....oMMmMo....',
    '....oMmmMMooooMMmMMo....',
    '.....oMmmmMMMMmmMMo.....',
    '......oMMmmmmmmMMo......',
    '.......oMMMMMMMMo.......',
    '........oooooooo........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  battery: [
    '........................',
    '........................',
    '.........oooooo.........',
    '........ohyyyyYo........',
    '......oooooooooooo......',
    '.....ohyyyyyyyyyyYo.....',
    '.....oyyyyyyyyyyyYo.....',
    '.....oooooooooooooo.....',
    '.....okkkkkkkkkkkko.....',
    '.....okkkkkyykkkkko.....',
    '.....okkkkyykkkkkko.....',
    '.....okkkyyyykkkkko.....',
    '.....okkkkkyykkkkko.....',
    '.....okkkkyykkkkkko.....',
    '.....okkkkkkkkkkkko.....',
    '.....okkkkkkkkkkkko.....',
    '.....oMMMMMMMMMMMMo.....',
    '.....ommmmmmmmmmmMo.....',
    '......oooooooooooo......',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  biscuit: [
    '........................',
    '........................',
    '........................',
    '.....oo..oo..oo..oo.....',
    '....ohbbohbbohbbohbo....',
    '...ohbbbbbbbbbbbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...obbBbbbBbbbBbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...obbBbbbBbbbBbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...obbBbbbBbbbBbbbbBo...',
    '...obbbbbbbbbbbbbbbBo...',
    '...oBBBBBBBBBBBBBBBBo...',
    '....oBBo.oBBo.oBBoBo....',
    '.....oo...oo...oo.o.....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  ketchup: [
    '........................',
    '.........oooooo.........',
    '........ohppppRo........',
    '........orrrrrRo........',
    '.........oooooo.........',
    '........ohwwwwso........',
    '........owrrrrso........',
    '.......ohwrrrrwso.......',
    '......ohrrrrrrrrRo......',
    '......oprrrrrrrrRo......',
    '......orwwwwwwwwRo......',
    '......orwhwwwwwwRo......',
    '......orwwrrrrwwRo......',
    '......orwwrllrwwRo......',
    '......orwwwwwwwwRo......',
    '......orrrrrrrrrRo......',
    '......orrrrrrrrrRo......',
    '......oRRRRRRRRRRo......',
    '......oRRRRRRRRRRo......',
    '.......oooooooooo.......',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  radio: [
    '........................',
    '..................oo....',
    '.................omMo...',
    '................omMo....',
    '...............omMo.....',
    '..............omMo......',
    '.....oooooooooomMoo.....',
    '....ohttttttttttttTo....',
    '....otttccccccctttTo....',
    '....otttcchcccctttTo....',
    '....otttccccccctttTo....',
    '....otttttttttttllTo....',
    '....otkkkkkkkkkkttTo....',
    '....otkmmkmmkmmkttTo....',
    '....otkkkkkkkkkkttTo....',
    '....otkmmkmmkmmkttTo....',
    '....otkkkkkkkkkkttTo....',
    '....oTTTTTTTTTTTTTTo....',
    '.....oooooooooooooo.....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  gold_egg: [
    '........................',
    '....h...................',
    '...hzh......oooo........',
    '....h.....oozzyyoo......',
    '.........ozzzzyyyyoo....',
    '........ozhzzzyyyyyYo...',
    '.......ozhhzzyyyyyyyYo..',
    '.......ozzzzyyyyyyyyyYo.',
    '......ozzzzyyyyyyyyyyYo.',
    '......ozzzzyyyyyyyyyyYo.',
    '......oyzzyyyyyyyyyyyYo.',
    '......oyyyyyyyyyyyyyYYo.',
    '......oyyyyyyyyyyyyyYYo.',
    '......oyyyyyyyyyyyyYYYo.',
    '.......oYyyyyyyyyyYYYo..',
    '.......oYYyyyyyyyYYYYo..',
    '........oYYYYYYYYYYYo...',
    '.........ooYYYYYYYoo....',
    '...........ooooooo...h..',
    '....................hzh.',
    '.....................h..',
    '........................',
    '........................',
    '........................',
  ],
  gpu_card: [
    '........................',
    '........................',
    '........................',
    '....h...................',
    '...oooooooooooooooooo...',
    '..ohyyyyyyyyyyyyyyyyYo..',
    '..okkkkkkkkkkkkkkkkkko..',
    '..ok..oooo....oooo..ko..',
    '..ok.omMMmo..omMMmo.ko..',
    '..ok.omkMmo..omkMmo.ko..',
    '..ok.omMMmo..omMMmo.ko..',
    '..ok..oooo....oooo..ko..',
    '..okkkkkkkkkkkkkkkkkko..',
    '..okyyyyyyyyyyyyyyyyko..',
    '..okMMMMMMMMMMMMMMMMko..',
    '...oooooooo..oooooooo...',
    '.....oyyYo....oyyYo.....',
    '......ooo......ooo......',
    '....................h...',
    '...................hzh..',
    '....................h...',
    '........................',
    '........................',
    '........................',
  ],
  // Gold & crimson swipe office keycard (office_key)
  office_key: [
    '........................',
    '........................',
    '........................',
    '....h...................',
    '...hzh..................',
    '..oooooooooooooooooooo..',
    '.ohyyyyyyyyyyyyyyyyyyYo.',
    '.oyrrrrrrrrrrrrrrrrrrYo.',
    '.oyrkkkkkkkkkkkkkkkkRYo.',
    '.oyrkkkkkkkkkkkkkkkkRYo.',
    '.oyrrrrrrrrrrrrrrrrrrYo.',
    '.oyrroooooorrrzzyrrrrYo.',
    '.oyrrozhhorrrzyyYrrrrYo.',
    '.oyrrozhhoorrzYYrrrrrYo.',
    '.oyrroooooorrrrrrrrrrYo.',
    '.oyrrrrrwwwwwwwrrrrrrYo.',
    '.oyrrrrrrrrrrrrrrrrrrYo.',
    '.oYRRRRRRRRRRRRRRRRRRYo.',
    '..oooooooooooooooooooo..',
    '...................h....',
    '..................hzh...',
    '...................h....',
    '........................',
    '........................',
  ],
  // Heavy brass industrial harbor vault key (port_key)
  port_key: [
    '........................',
    '........................',
    '.....h..................',
    '....hzh.................',
    '....oooooooo............',
    '...ohzzyyyyYo...........',
    '..ohzyyoooyyYo..........',
    '..ozyyo...oyyYo.........',
    '..ozyyo...oyyYo.........',
    '..oyyyoo.ooyyYo.........',
    '...oYyyyyyyyYoo.........',
    '....ooYYYYyyYyyoo.......',
    '......ooooyyYyyyyoo.....',
    '..........oYyyYyyyyoo...',
    '...........oYyyYyyyyYo..',
    '............oYyyYyyYYo..',
    '.............oYyyYooo...',
    '..............oYyyyYo...',
    '...............oYoYYo...',
    '................o..oo...',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // Olive-green fragmentation grenade with brass spoon & pull-pin ring (grenade)
  grenade: [
    '........................',
    '........................',
    '..........ooooo.........',
    '........oohmmmooo.......',
    '.......ommo..ommyo......',
    '.......ommo.ookyyo......',
    '........oookkkkyyo......',
    '.......oooooooooo.......',
    '......oheeetttttTo......',
    '.....oheettTtttTtTo.....',
    '....oheetttTtttTttTo....',
    '....oetooooooooootTo....',
    '....oetttTttttTtttTo....',
    '....oetttTttttTtttTo....',
    '....oetooooooooootTo....',
    '....oetttTttttTtttTo....',
    '....oetttTttttTtttTo....',
    '.....oTTTTTTTTTTTTo.....',
    '......oTTTTTTTTTTo......',
    '.......oooooooooo.......',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // Tier-1 Olive-Green Light Kevlar Vest (armor_1)
  armor_1: [
    '........................',
    '........................',
    '.....oooo......oooo.....',
    '....oheeTo....oheeTo....',
    '....oetttTo..oetttTo....',
    '....oetttToooettttTo....',
    '...oheettttttttttttTo...',
    '...oetttffttttfftttTo...',
    '...oetttffttttfftttTo...',
    '...oettttttttttttttTo...',
    '...oettttoooooottttTo...',
    '...oetttotttttTotttTo...',
    '...oetttotttttTotttTo...',
    '...oetttotttttTotttTo...',
    '...oettttoooooottttTo...',
    '...oettttttttttttttTo...',
    '...oettttttttttttttTo...',
    '...oTTTTTTTTTTTTTTTTo...',
    '....oooooooooooooooo....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // Tier-2 Navy Tactical Plate Carrier Vest (armor_2)
  armor_2: [
    '........................',
    '........................',
    '....ooooo......ooooo....',
    '...ohaaanNo..ohaaanNo...',
    '...oannnnNo..oannnnNo...',
    '...oannnnNooooannnnNo...',
    '..ohannnnnnnnnnnnnnnNo..',
    '..oannnmmnnnnnnmmnnnNo..',
    '..oannnmmnnnnnnmmnnnNo..',
    '..oannnnooooooonnnnnNo..',
    '..oannnohaaaaanNonnnNo..',
    '..oannnoannnnnnNonnnNo..',
    '..oannnoannmmnnNonnnNo..',
    '..oannnoannnnnnNonnnNo..',
    '..oannnoNNNNNNNNonnnNo..',
    '..oannnnooooooonnnnnNo..',
    '..oannnnkknnnkknnnnnNo..',
    '..oNNNNNNNNNNNNNNNNNNo..',
    '...oooooooooooooooooo...',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // Tier-3 Heavy Dark-Gold Juggernaut Armor Vest (armor_3)
  armor_3: [
    '........................',
    '....h...................',
    '...oohooo......oohooo...',
    '..ohzzyyqQo..ohzzyyqQo..',
    '..ozyyqqqqQoooyyqqqqQo..',
    '.ohyyqqqqqqqqqqqqqqqqQo.',
    '.oyqqqkkqqqqqqqqkkqqqQo.',
    '.oyqqqmmqqqqqqqqmmqqqQo.',
    '.oyqqqqqooooooooqqqqqQo.',
    '.oyqqqqohzzyyyyyQoqqqQo.',
    '.oyqqqqozyyqqqqqQoqqqQo.',
    '.oyqqqqoyqmmkkmmQoqqqQo.',
    '.oyqqqqoyqqqqqqqQoqqqQo.',
    '.oyqqqqoQQQQQQQQQoqqqQo.',
    '.oyqqqqqooooooooqqqqqQo.',
    '.oyqqqqkkqqqqqqkkqqqqQo.',
    '.oQqqqqqqqqqqqqqqqqqqQo.',
    '.oQQQQQQQQQQQQQQQQQQQQo.',
    '..oooooooooooooooooooo..',
    '...................h....',
    '..................hzh...',
    '...................h....',
    '........................',
    '........................',
  ],
};

const UI_ICON_GRIDS: Record<UiIconKind, readonly string[]> = {
  // 24x24 outlined short rifle matching 3D goose rifle (wood stock + steel receiver + curved mag + front sight)
  short_rifle: [
    '........................',
    '........................',
    '........................',
    '..................oo....',
    '.................omko...',
    '................ohkko...',
    '...............ohmmko...',
    '..............ohkmko....',
    '.............ohkmko.....',
    '.........oooohkmko......',
    '........ohmmmmkko.......',
    '.......ohkkmmkko........',
    '......ohkkkmkko.........',
    '.....oouukkkko..........',
    '....oouuukkkooo.........',
    '...oouuUukko.oko........',
    '..oouuUUoo..okkko.......',
    '.oouUUUoo....okko.......',
    '.oouUUoo......ooo.......',
    '..oooo..................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 outlined short-barrel pump shotgun (heavy double tube + chunky wood pump forend + sawed wood grip)
  pump_shotgun: [
    '........................',
    '........................',
    '........................',
    '........................',
    '................oooo....',
    '...............ohmmko...',
    '..............ohmmkko...',
    '.............ohmmmkko...',
    '............ohmmkkMko...',
    '..........oohmmkkMko....',
    '.........ohuuuukMko.....',
    '........ohuUuukMko......',
    '.......ohuuUukMko.......',
    '......ohkkUUkkko........',
    '.....ohkkkkkkko.........',
    '....oouukkkkko..........',
    '...oouuUukkkko..........',
    '..oouuUUoo.ooo..........',
    '..oouUUoo...............',
    '...oooo.................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 compact tactical SMG (folding wire stock + stubby barrel + straight vertical stick mag)
  smg: [
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
    '..................ooo...',
    '.................omko...',
    '............ooooohkko...',
    '...........ohmmmmkko....',
    '......ooooohkkkkkko.....',
    '.....ohmmmkmmmmkko......',
    '....ohkmmkkkkkkko.......',
    '...ohkk.okkkkooko.......',
    '..ohkko..okko.oko.......',
    '..okko...okko.okko......',
    '...oo....okko..okko.....',
    '.........okko...okko....',
    '..........oo....okko....',
    '.................oo.....',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 long-barrel marksman DMR with mounted optic scope & solid stock
  dmr: [
    '........................',
    '........................',
    '...................oo...',
    '..................omko..',
    '.................ohkko..',
    '.........oooo...ohkko...',
    '........ohccko.ohkko....',
    '........okkkkoohkko.....',
    '.........ooookkkko......',
    '........ohmmmmkko.......',
    '.......ohkkkkkko........',
    '......ohkmmkkko.........',
    '.....oouukkkko..........',
    '....oouuukkkooo.........',
    '...oouuUukko.oko........',
    '..oouuUUoo...okko.......',
    '.oouUUUoo.....ooo.......',
    '.oouUUoo................',
    '..oooo..................',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 red-dot / holographic tactical optic sight mod (optic)
  optic: [
    '........................',
    '........................',
    '........................',
    '........oooooooo........',
    '.......ohmmmmmmko.......',
    '......ohkcccccckko......',
    '.....ohkccchcccckko.....',
    '.....okcccrrcccckko.....',
    '.....okccrrrrccckko.....',
    '.....okcccrrcccckko.....',
    '.....okccccccccckko.....',
    '.....okCCCCCCCCkkko.....',
    '......okkkkkkkkko.......',
    '......ohmmmmmmmko.......',
    '.....ohkkkkkkkkkko......',
    '....ohkkkmmmmkkkko......',
    '....okkkkkkkkkkkko......',
    '....ooookkkkkkoooo......',
    '........oooooo..........',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 extended curved high-capacity magazine mod (ext_mag)
  ext_mag: [
    '........................',
    '........................',
    '........oooooooo........',
    '.......ohyyyyyyYo.......',
    '......oooyyYYyyooo......',
    '......ohkkkkkkkkko......',
    '......ohkmmmmmmkko......',
    '......okkkkkkkkkko......',
    '.......okkkkkkkkko......',
    '.......ohkmmmmmkko......',
    '.......okkkkkkkkko......',
    '........okkkkkkkko......',
    '........ohkmmmmkko......',
    '........okkkkkkkko......',
    '.........okkkkkkko......',
    '.........okkkkkkkko.....',
    '.........ohkmmmmkko.....',
    '..........okkkkkkko.....',
    '..........ohyyyyyYo.....',
    '..........ooooooooo.....',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 matte-black cylindrical tactical suppressor mod (silencer)
  silencer: [
    '........................',
    '........................',
    '........................',
    '.................ooo....',
    '................ohkko...',
    '...............ohmmkko..',
    '..............ohkmmkko..',
    '.............ohkkkmkko..',
    '............ohkmmkkko...',
    '...........ohkkkmkko....',
    '..........ohkmmkkko.....',
    '.........ohkkkmkko......',
    '........ohkmmkkko.......',
    '.......ohkkkmkko........',
    '......ohmmmmkko.........',
    '.....ohmmkkkko..........',
    '....ohmMkkooo...........',
    '....oMMkko..............',
    '.....oooo...............',
    '........................',
    '........................',
    '........................',
    '........................',
    '........................',
  ],
  // 24x24 outlined olive-green military backpack matching 3D goose backpack (V6 unified palette)
  bag_icon: [
    '........................',
    '........................',
    '........oooooooo........',
    '.......ohffffffo........',
    '.......offooooflo.......',
    '.....oooooooooooooo.....',
    '....oheeeeeeeeeeeeTo....',
    '...oheettttttttttttTo...',
    '...oetttffttttffttttTo..',
    '...oetttffttttffttttTo..',
    '...oetttmyttttmyttttTo..',
    '...oetttttttttttttttTo..',
    '...oetoooooooooooootTo..',
    '...oetohtttttttttTotTo..',
    '...oetottttttttttTotTo..',
    '...oetotttfffftttTotTo..',
    '...oetotttmyymtttTotTo..',
    '...oetottttttttttTotTo..',
    '...oetoTTTTTTTTTTTotTo..',
    '...oetoooooooooooootTo..',
    '...oTTTTTTTTTTTTTTTTTo..',
    '....ooooooooooooooooo...',
    '........................',
    '........................',
  ],
};

function renderPixelGridToCanvas(
  grid: readonly string[],
  createOffscreenCanvas?: OffscreenCanvasFactory,
): OffscreenCanvasLike {
  // Render at 48x48 (exact 2x integer pixel scale of 24x24) for razor-sharp UI display
  const scale = 2;
  const [canvas, ctx] = makeCanvas(24 * scale, 24 * scale, createOffscreenCanvas);
  for (let y = 0; y < 24; y++) {
    const row = grid[y] ?? '';
    for (let x = 0; x < 24; x++) {
      const ch = row[x] ?? '.';
      const fill = ICON_COLORS[ch];
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }
  return canvas;
}

/**
 * Renders a 24x24 (scaled 48x48) pixel-art item icon onto an OffscreenCanvasLike
 * for direct Canvas 2D drawImage() on WeChat MiniGame (zero DOM when factory supplied).
 */
export function getItemIconCanvas(
  id: ItemKind | UiIconKind,
  createOffscreenCanvas?: OffscreenCanvasFactory,
): OffscreenCanvasLike {
  const grid =
    (ICON_GRIDS as Record<string, readonly string[] | undefined>)[id] ??
    (UI_ICON_GRIDS as Record<string, readonly string[] | undefined>)[id] ??
    ICON_GRIDS.cash;
  if (!createOffscreenCanvas) {
    const key = `item:${id}`;
    const cached = ICON_CANVAS_CACHE.get(key);
    if (cached) return cached;
    const canvas = renderPixelGridToCanvas(grid);
    ICON_CANVAS_CACHE.set(key, canvas);
    return canvas;
  }
  return renderPixelGridToCanvas(grid, createOffscreenCanvas);
}

/**
 * Renders a 24x24 (scaled 48x48) unified pixel-art UI icon
 * onto an OffscreenCanvasLike for direct Canvas 2D drawImage() (zero DOM when factory supplied).
 */
export function getUiIconCanvas(
  kind: UiIconKind,
  createOffscreenCanvas?: OffscreenCanvasFactory,
): OffscreenCanvasLike {
  const grid =
    (UI_ICON_GRIDS as Record<string, readonly string[] | undefined>)[kind] ??
    (ICON_GRIDS as Record<string, readonly string[] | undefined>)[kind] ??
    UI_ICON_GRIDS.short_rifle;
  if (!createOffscreenCanvas) {
    const key = `ui:${kind}`;
    const cached = ICON_CANVAS_CACHE.get(key);
    if (cached) return cached;
    const canvas = renderPixelGridToCanvas(grid);
    ICON_CANVAS_CACHE.set(key, canvas);
    return canvas;
  }
  return renderPixelGridToCanvas(grid, createOffscreenCanvas);
}

/**
 * Renders and caches a 24x24 pixel-art item icon as a PNG data URL,
 * sharing the exact same warm-dusk palette & crisp pixel language as the 3D scene.
 */
export function getItemIconDataUrl(
  id: ItemKind | UiIconKind,
  createOffscreenCanvas?: OffscreenCanvasFactory,
): string {
  const key = `item:${id}`;
  if (!createOffscreenCanvas) {
    const cached = ICON_DATA_URL_CACHE.get(key);
    if (cached) return cached;
  }
  try {
    const canvas = getItemIconCanvas(id, createOffscreenCanvas);
    const url = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : FALLBACK_1PX_PNG;
    if (!createOffscreenCanvas) {
      ICON_DATA_URL_CACHE.set(key, url);
    }
    return url;
  } catch {
    return FALLBACK_1PX_PNG;
  }
}

/**
 * Renders and caches a 24x24 pixel-art HUD icon ('short_rifle' | 'bag_icon') as a PNG data URL.
 */
export function getUiIconDataUrl(
  kind: UiIconKind,
  createOffscreenCanvas?: OffscreenCanvasFactory,
): string {
  const key = `ui:${kind}`;
  if (!createOffscreenCanvas) {
    const cached = ICON_DATA_URL_CACHE.get(key);
    if (cached) return cached;
  }
  try {
    const canvas = getUiIconCanvas(kind, createOffscreenCanvas);
    const url = typeof canvas.toDataURL === 'function' ? canvas.toDataURL('image/png') : FALLBACK_1PX_PNG;
    if (!createOffscreenCanvas) {
      ICON_DATA_URL_CACHE.set(key, url);
    }
    return url;
  } catch {
    return FALLBACK_1PX_PNG;
  }
}
