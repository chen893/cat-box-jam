import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import type {
  ArmorTier,
  BossKind,
  ContainerKind,
  CosmeticLoadout,
  DoorEntity,
  FeatherColorId,
  HelmetStyleId,
  HideoutStationDef,
  HideoutStationKind,
  MapDef,
  MapId,
  ObstacleBox,
  RoofZone,
  WeaponId,
} from '@goose-extract/core';
import type { PixelTextureBank } from './pixel-textures.ts';

// ============================================================================
// Lightweight Zero-Dep BufferGeometry Merger & UV Swatch Helpers
// ============================================================================

const _mat4 = new Matrix4();
const _pos = new Vector3();
const _quat = new Quaternion();
const _euler = new Euler();
const _scale = new Vector3(1, 1, 1);

/**
 * Merges an array of BufferGeometries (normalizing indexed -> non-indexed)
 * into a single draw-call geometry, and disposes all source geometries.
 */
export function mergeGeometries(geos: BufferGeometry[]): BufferGeometry {
  if (geos.length === 0) {
    return new BufferGeometry();
  }

  const normalized: BufferGeometry[] = [];
  let totalVerts = 0;

  for (let i = 0; i < geos.length; i++) {
    const src = geos[i]!;
    const g = src.index ? src.toNonIndexed() : src;
    if (g !== src) {
      src.dispose();
    }
    const posAttr = g.getAttribute('position');
    if (!posAttr || posAttr.count === 0) {
      g.dispose();
      continue;
    }
    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    totalVerts += posAttr.count;
    normalized.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);

  let offset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i]!;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const u = g.getAttribute('uv');
    const count = p.count;

    for (let v = 0; v < count; v++) {
      const p3 = (offset + v) * 3;
      positions[p3] = p.getX(v);
      positions[p3 + 1] = p.getY(v);
      positions[p3 + 2] = p.getZ(v);

      normals[p3] = n.getX(v);
      normals[p3 + 1] = n.getY(v);
      normals[p3 + 2] = n.getZ(v);

      const u2 = (offset + v) * 2;
      if (u) {
        uvs[u2] = u.getX(v);
        uvs[u2 + 1] = u.getY(v);
      } else {
        uvs[u2] = 0;
        uvs[u2 + 1] = 0;
      }
    }
    offset += count;
    g.dispose();
  }

  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(positions, 3));
  merged.setAttribute('normal', new BufferAttribute(normals, 3));
  merged.setAttribute('uv', new BufferAttribute(uvs, 2));
  merged.computeBoundingSphere();
  return merged;
}

/** Remaps all UVs in a geometry into a sub-rectangle [u0..u1, v0..v1] */
function remapUv(geo: BufferGeometry, u0: number, v0: number, u1: number, v1: number): BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    const du = u1 - u0;
    const dv = v1 - v0;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, u0 + uv.getX(i) * du, v0 + uv.getY(i) * dv);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/** Scales UVs for world-space tiling on walls & containers */
function scaleUv(geo: BufferGeometry, sx: number, sy: number): BufferGeometry {
  const uv = geo.getAttribute('uv');
  if (uv) {
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
    }
    uv.needsUpdate = true;
  }
  return geo;
}

/** Maps a geometry onto tile (col, row) of the 4x4 character palette (row 0 = top) */
function mapCharSwatch(geo: BufferGeometry, col: number, row: number): BufferGeometry {
  const pad = 0.025; // Inset to prevent any mipmap bleed across adjacent swatches
  const u0 = col * 0.25 + pad;
  const u1 = (col + 1) * 0.25 - pad;
  const v1 = 1.0 - row * 0.25 - pad;
  const v0 = 1.0 - (row + 1) * 0.25 + pad;
  return remapUv(geo, u0, v0, u1, v1);
}

/**
 * Maps UVs into tile (col..col+colSpan, row..row+rowSpan) of the 4x4 (256x256 POT) staticWorldAtlas.
 * Row 0 is top (Canvas y=0..64 => UV v=0.75..1.0). Inset pad prevents mipmap edge bleed.
 */
function mapStaticAtlasTile(
  geo: BufferGeometry,
  col: number,
  row: number,
  colSpan = 1,
  rowSpan = 1,
): BufferGeometry {
  const pad = 0.005;
  const u0 = col * 0.25 + pad;
  const u1 = (col + colSpan) * 0.25 - pad;
  const v1 = 1.0 - row * 0.25 - pad;
  const v0 = 1.0 - (row + rowSpan) * 0.25 + pad;
  return remapUv(geo, u0, v0, u1, v1);
}

/**
 * Remaps ONLY upward-facing (+Y normal > 0.5) vertices into a staticWorldAtlas tile (e.g. thick snowdrift cap (2,3)).
 * Adds +0 triangles and +0 Draw Calls while giving snow_outpost crates, containers & pine crowns gleaming snow tops!
 */
function remapTopFaceToAtlasTile(
  geo: BufferGeometry,
  atlasCol: number,
  atlasRow: number,
): BufferGeometry {
  const norm = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv');
  if (!norm || !uv) return geo;
  const pad = 0.012;
  const u0 = atlasCol * 0.25 + pad;
  const u1 = (atlasCol + 1) * 0.25 - pad;
  const v1 = 1.0 - atlasRow * 0.25 - pad;
  const v0 = 1.0 - (atlasRow + 1) * 0.25 + pad;
  const du = u1 - u0;
  const dv = v1 - v0;
  for (let i = 0; i < norm.count; i++) {
    if (norm.getY(i) > 0.5) {
      // Normalize existing UV back into [0..1] modulo cell before projecting onto cap tile
      const lu = ((uv.getX(i) * 4) % 1 + 1) % 1;
      const lv = ((uv.getY(i) * 4) % 1 + 1) % 1;
      uv.setXY(i, u0 + lu * du, v0 + lv * dv);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Maps UVs into a 16x16 swatch (swatchCol, swatchRow) inside the charPalette tile (3, 1) of staticWorldAtlas.
 */
function mapStaticAtlasCharSwatch(
  geo: BufferGeometry,
  swatchCol: number,
  swatchRow: number,
): BufferGeometry {
  const tileU0 = 0.75; // col 3
  const tileVTop = 0.75; // row 1 top (Canvas y=64 => v=0.75)
  const cell = 0.0625; // 16 / 256
  const pad = 0.006;
  const u0 = tileU0 + swatchCol * cell + pad;
  const u1 = tileU0 + (swatchCol + 1) * cell - pad;
  const v1 = tileVTop - swatchRow * cell - pad;
  const v0 = tileVTop - (swatchRow + 1) * cell + pad;
  return remapUv(geo, u0, v0, u1, v1);
}

function makeStaticAtlasBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  atlasCol: number,
  atlasRow: number,
  rx = 0,
  ry = 0,
  rz = 0,
): BoxGeometry {
  const geo = makeTransformedBox(w, h, d, x, y, z, rx, ry, rz);
  mapStaticAtlasTile(geo, atlasCol, atlasRow);
  return geo;
}

function makeStaticAtlasCharPart(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  swatchCol: number,
  swatchRow: number,
  rx = 0,
  ry = 0,
  rz = 0,
): BoxGeometry {
  const geo = makeTransformedBox(w, h, d, x, y, z, rx, ry, rz);
  mapStaticAtlasCharSwatch(geo, swatchCol, swatchRow);
  return geo;
}

/**
 * Emits a box subdivided along its long horizontal axis into tiled atlas segments (capped <= 6)
 * so every face UV stays cleanly inside [0..1] of its staticWorldAtlas tile (zero atlas bleed!).
 */
function addTiledStaticAtlasBox(
  bucket: BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  atlasCol: number,
  atlasRow: number,
  tileLen: number,
): void {
  const alongX = w >= d;
  const len = alongX ? w : d;
  const segs = Math.min(6, Math.max(1, Math.round(len / tileLen)));
  if (segs === 1) {
    bucket.push(makeStaticAtlasBox(w, h, d, x, y, z, atlasCol, atlasRow));
    return;
  }
  const segLen = len / segs;
  for (let i = 0; i < segs; i++) {
    const off = -len * 0.5 + (i + 0.5) * segLen;
    if (alongX) {
      bucket.push(makeStaticAtlasBox(segLen, h, d, x + off, y, z, atlasCol, atlasRow));
    } else {
      bucket.push(makeStaticAtlasBox(w, h, segLen, x, y, z + off, atlasCol, atlasRow));
    }
  }
}

function makeTransformedBox(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): BoxGeometry {
  const geo = new BoxGeometry(w, h, d);
  _pos.set(x, y, z);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scale.set(1, 1, 1);
  _mat4.compose(_pos, _quat, _scale);
  geo.applyMatrix4(_mat4);
  return geo;
}

function makeCharPart(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  swatchCol: number,
  swatchRow: number,
  rx = 0,
  ry = 0,
  rz = 0,
): BoxGeometry {
  const geo = makeTransformedBox(w, h, d, x, y, z, rx, ry, rz);
  mapCharSwatch(geo, swatchCol, swatchRow);
  return geo;
}

// ============================================================================
// Static World Builder (Batched by Material => Low Draw Call Budget)
// ============================================================================

export interface StaticWorldBuild {
  group: Group;
  dispose: () => void;
}

function addContainerGeometry(
  o: ObstacleBox,
  atlasCol: number,
  bodyBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
  isSnowMap = false,
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;
  const alongX = w >= d;

  // Main container hull (tiled cleanly inside staticWorldAtlas tile; snow_outpost gets thick snow roof top!)
  const hullStartIdx = bodyBucket.length;
  addTiledStaticAtlasBox(bodyBucket, w, h, d, o.x, h * 0.5, o.z, atlasCol, 0, 2.4);
  if (isSnowMap) {
    for (let k = hullStartIdx; k < bodyBucket.length; k++) {
      remapTopFaceToAtlasTile(bodyBucket[k]!, 2, 3);
    }
  }

  // Real 3D corrugated top roof ribs + outer side ribs for crisp sunlight micro-shadows (ref 01)
  const ribCount = Math.max(4, Math.floor((alongX ? w : d) * 1.4));
  const span = (alongX ? w : d) - 0.5;
  const roofRibCol = isSnowMap ? 2 : atlasCol;
  const roofRibRow = isSnowMap ? 3 : 0;
  for (let i = 0; i < ribCount; i++) {
    const t = ribCount > 1 ? i / (ribCount - 1) - 0.5 : 0;
    const offset = t * span;
    if (alongX) {
      bodyBucket.push(makeStaticAtlasBox(0.16, 0.08, d - 0.14, o.x + offset, h + 0.04, o.z, roofRibCol, roofRibRow));
      bodyBucket.push(makeStaticAtlasBox(0.14, h - 0.28, 0.06, o.x + offset, h * 0.5, o.z + o.halfD + 0.02, atlasCol, 0));
      bodyBucket.push(makeStaticAtlasBox(0.14, h - 0.28, 0.06, o.x + offset, h * 0.5, o.z - o.halfD - 0.02, atlasCol, 0));
    } else {
      bodyBucket.push(makeStaticAtlasBox(w - 0.14, 0.08, 0.16, o.x, h + 0.04, o.z + offset, roofRibCol, roofRibRow));
      bodyBucket.push(makeStaticAtlasBox(0.06, h - 0.28, 0.14, o.x + o.halfW + 0.02, h * 0.5, o.z + offset, atlasCol, 0));
      bodyBucket.push(makeStaticAtlasBox(0.06, h - 0.28, 0.14, o.x - o.halfW - 0.02, h * 0.5, o.z + offset, atlasCol, 0));
    }
  }

  // Heavy double-door vertical locking rods on container ends (iconic detail from ref 01!)
  const rodOffsets = [-0.62, -0.22, 0.22, 0.62];
  for (let end = -1; end <= 1; end += 2) {
    for (let r = 0; r < rodOffsets.length; r++) {
      const ro = rodOffsets[r]! * Math.min(1, (alongX ? o.halfD : o.halfW) * 0.85);
      if (alongX) {
        const ex = o.x + end * (o.halfW + 0.045);
        darkMetalBucket.push(makeStaticAtlasBox(0.06, h - 0.22, 0.06, ex, h * 0.5, o.z + ro, 2, 1));
        darkMetalBucket.push(makeStaticAtlasBox(0.09, 0.14, 0.12, ex, h * 0.28, o.z + ro, 2, 1));
        darkMetalBucket.push(makeStaticAtlasBox(0.09, 0.14, 0.12, ex, h * 0.72, o.z + ro, 2, 1));
      } else {
        const ez = o.z + end * (o.halfD + 0.045);
        darkMetalBucket.push(makeStaticAtlasBox(0.06, h - 0.22, 0.06, o.x + ro, h * 0.5, ez, 2, 1));
        darkMetalBucket.push(makeStaticAtlasBox(0.12, 0.14, 0.09, o.x + ro, h * 0.28, ez, 2, 1));
        darkMetalBucket.push(makeStaticAtlasBox(0.12, 0.14, 0.09, o.x + ro, h * 0.72, ez, 2, 1));
      }
    }
  }
}

function addBusGeometry(
  o: ObstacleBox,
  busBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;
  const alongX = w >= d;
  const length = alongX ? w : d;
  const width = alongX ? d : w;

  // Main chassis raised slightly off ground on sturdy tires (matching ref 03!)
  const bodyBottom = 0.42;
  const bodyH = h - bodyBottom - 0.16;
  const bodyCenterY = bodyBottom + bodyH * 0.5;

  const mainBody = makeTransformedBox(
    alongX ? length - 0.16 : width - 0.08,
    bodyH,
    alongX ? width - 0.08 : length - 0.16,
    o.x,
    bodyCenterY,
    o.z,
  );
  mapStaticAtlasTile(mainBody, 0, 2, 2, 1);
  busBucket.push(mainBody);

  // Slightly chamfered teal roof crown
  const roofCap = makeTransformedBox(
    alongX ? length - 0.42 : width - 0.3,
    0.16,
    alongX ? width - 0.3 : length - 0.42,
    o.x,
    bodyBottom + bodyH + 0.08,
    o.z,
  );
  // Map roof crown strictly to solid teal upper band of bus texture (v: 0.86..0.98) inside atlas tile (0..1, 2)
  remapUv(roofCap, 0.05, 0.86, 0.95, 0.98);
  mapStaticAtlasTile(roofCap, 0, 2, 2, 1);
  busBucket.push(roofCap);

  // Twin dark pixel rooftop AC units (signature detail from ref 03)
  const acOffsets = [-length * 0.22, length * 0.22];
  for (let i = 0; i < acOffsets.length; i++) {
    const off = acOffsets[i]!;
    const acX = alongX ? o.x + off : o.x;
    const acZ = alongX ? o.z : o.z + off;
    const acW = alongX ? 1.55 : width * 0.56;
    const acD = alongX ? width * 0.56 : 1.55;
    darkMetalBucket.push(makeStaticAtlasBox(acW, 0.24, acD, acX, h + 0.06, acZ, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(acW * 0.72, 0.08, acD * 0.72, acX, h + 0.2, acZ, 2, 1));
  }

  // Front & rear heavy dark bumpers + undercarriage skirt
  const bumperOffset = length * 0.5 - 0.02;
  if (alongX) {
    darkMetalBucket.push(makeStaticAtlasBox(0.24, 0.34, width + 0.04, o.x - bumperOffset, 0.46, o.z, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(0.24, 0.34, width + 0.04, o.x + bumperOffset, 0.46, o.z, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(length - 1.2, 0.24, width - 0.45, o.x, 0.34, o.z, 2, 1));
  } else {
    darkMetalBucket.push(makeStaticAtlasBox(width + 0.04, 0.34, 0.24, o.x, 0.46, o.z - bumperOffset, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(width + 0.04, 0.34, 0.24, o.x, 0.46, o.z + bumperOffset, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(width - 0.45, 0.24, length - 1.2, o.x, 0.34, o.z, 2, 1));
  }

  // 4 chunky pixel black rubber tires firmly seated at y=0 (matching ref 03)
  const wheelAxles = [-length * 0.31, length * 0.31];
  const wheelSides = [-width * 0.5 + 0.14, width * 0.5 - 0.14];
  for (let a = 0; a < wheelAxles.length; a++) {
    for (let s = 0; s < wheelSides.length; s++) {
      const wx = alongX ? o.x + wheelAxles[a]! : o.x + wheelSides[s]!;
      const wz = alongX ? o.z + wheelSides[s]! : o.z + wheelAxles[a]!;
      const wheel = new CylinderGeometry(0.46, 0.46, 0.34, 10);
      if (alongX) {
        wheel.rotateX(Math.PI * 0.5);
      } else {
        wheel.rotateZ(Math.PI * 0.5);
      }
      wheel.translate(wx, 0.46, wz);
      mapStaticAtlasTile(wheel, 2, 1);
      darkMetalBucket.push(wheel);
    }
  }
}

function addConcreteWallGeometry(
  o: ObstacleBox,
  concreteBucket: BufferGeometry[],
  useBiomeCap = false,
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;
  const alongX = w >= d;
  const len = alongX ? w : d;
  const capCol = 2;
  const capRow = useBiomeCap ? 3 : 0;

  // Main concrete/timber/sandstone/steel slab (tiled cleanly inside staticWorldAtlas tile (2, 0))
  addTiledStaticAtlasBox(concreteBucket, w, h - 0.16, d, o.x, (h - 0.16) * 0.5, o.z, 2, 0, 2.8);

  // Overhanging top coping cap (biomeCap tile (2,3) => thick gleaming snowdrift cap on snow_outpost!)
  concreteBucket.push(makeStaticAtlasBox(w + 0.14, 0.18, d + 0.14, o.x, h - 0.09, o.z, capCol, capRow));

  // Base plinth
  concreteBucket.push(makeStaticAtlasBox(w + 0.12, 0.24, d + 0.12, o.x, 0.12, o.z, 2, 0));

  // Periodic buttress pillars every ~3.8m
  const pillarCount = Math.floor(len / 3.8);
  if (pillarCount >= 1) {
    for (let i = 0; i <= pillarCount; i++) {
      const frac = pillarCount > 0 ? i / pillarCount - 0.5 : 0;
      const off = frac * (len - 0.6);
      const px = alongX ? o.x + off : o.x;
      const pz = alongX ? o.z : o.z + off;
      const pw = alongX ? 0.36 : w + 0.18;
      const pd = alongX ? d + 0.18 : 0.36;
      const pillar = makeStaticAtlasBox(pw, h + 0.04, pd, px, (h + 0.04) * 0.5, pz, 2, 0);
      if (useBiomeCap) {
        remapTopFaceToAtlasTile(pillar, 2, 3);
      }
      concreteBucket.push(pillar);
    }
  }
}

function addBrickWallGeometry(
  o: ObstacleBox,
  brickBucket: BufferGeometry[],
  concreteBucket: BufferGeometry[],
  useBiomeCap = false,
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;

  addTiledStaticAtlasBox(brickBucket, w, h - 0.12, d, o.x, (h - 0.12) * 0.5, o.z, 3, 0, 2.4);

  // Clean biome coping lintel cap on top (thick snow cap on snow_outpost, sandstone on desert, steel on port)
  concreteBucket.push(
    makeStaticAtlasBox(w + 0.08, 0.14, d + 0.08, o.x, h - 0.07, o.z, 2, useBiomeCap ? 3 : 0),
  );
}

function addSandbagGeometry(
  o: ObstacleBox,
  sandbagBucket: BufferGeometry[],
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;
  const alongX = w >= d;
  const len = alongX ? w : d;
  const thick = alongX ? d : w;

  const rows = 3;
  const bagH = h / rows;
  const bagsPerRow = Math.max(2, Math.round(len / 0.85));
  const bagLen = len / bagsPerRow;

  for (let r = 0; r < rows; r++) {
    const count = r === rows - 1 ? Math.max(1, bagsPerRow - 1) : bagsPerRow;
    const rowLen = count * bagLen;
    for (let i = 0; i < count; i++) {
      const off = -rowLen * 0.5 + (i + 0.5) * bagLen;
      const jitterY = ((r * 7 + i * 13) % 5 - 2) * 0.015;
      const yawJit = ((r * 11 + i * 5) % 7 - 3) * 0.03;
      const bx = alongX ? o.x + off : o.x + (r % 2 === 0 ? 0.04 : -0.04);
      const bz = alongX ? o.z + (r % 2 === 0 ? 0.04 : -0.04) : o.z + off;
      const by = (r + 0.5) * bagH + jitterY;
      const bw = alongX ? bagLen * 0.96 : thick * (1 - r * 0.08);
      const bd = alongX ? thick * (1 - r * 0.08) : bagLen * 0.96;
      sandbagBucket.push(makeStaticAtlasBox(bw, bagH * 0.94, bd, bx, by, bz, 0, 1, 0, yawJit, 0));
    }
  }
}

function addCargoStackGeometry(
  o: ObstacleBox,
  cargoBucket: BufferGeometry[],
  isSnowMap = false,
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;

  // Lower tier: 2x2 or 3x1 strapped biome supply crates (snow_outpost top faces get crisp snow blanket!)
  const lowerH = Math.min(1.05, h * 0.58);
  const cols = Math.max(1, Math.round(w / 1.05));
  const rows = Math.max(1, Math.round(d / 1.05));
  const cw = w / cols;
  const cd = d / rows;

  for (let cx = 0; cx < cols; cx++) {
    for (let cz = 0; cz < rows; cz++) {
      const x = o.x - o.halfW + (cx + 0.5) * cw;
      const z = o.z - o.halfD + (cz + 0.5) * cd;
      const box = makeStaticAtlasBox(cw * 0.94, lowerH, cd * 0.94, x, lowerH * 0.5, z, 1, 1);
      if (isSnowMap) {
        remapTopFaceToAtlasTile(box, 2, 3);
      }
      cargoBucket.push(box);
    }
  }

  // Upper tier slightly inset & gently skewed for hand-stacked miniature charm
  if (h > 1.25) {
    const upperH = h - lowerH;
    const ux = o.x - w * 0.05;
    const uz = o.z + d * 0.04;
    const topBox = makeStaticAtlasBox(w * 0.72, upperH, d * 0.76, ux, lowerH + upperH * 0.5, uz, 1, 1, 0, 0.07, 0);
    if (isSnowMap) {
      remapTopFaceToAtlasTile(topBox, 2, 3);
    }
    cargoBucket.push(topBox);
  }
}

function addPineTreeGeometry(
  o: ObstacleBox,
  pineBucket: BufferGeometry[],
  trunkBucket: BufferGeometry[],
  pineAtlasCol: number,
  pineAtlasRow: number,
  isSnowMap = false,
): void {
  const r = Math.max(o.halfW, o.halfD) * 1.48;
  const h = o.height;

  // Chunky wooden trunk (mapped into charPalette tile (3, 1) of staticWorldAtlas)
  const trunkH = h * 0.30;
  const trunk = new CylinderGeometry(r * 0.16, r * 0.24, trunkH, 6);
  trunk.translate(o.x, trunkH * 0.5, o.z);
  mapStaticAtlasCharSwatch(trunk, 2, 3); // crate wood brown
  trunkBucket.push(trunk);

  // 4 layered rounded scalloped miniature spruce tiers (T-P1-1 / Wave 4: snow_outpost emphasizes gleaming white snow crowns!)
  const tiers: ReadonlyArray<readonly [number, number, number, number, number, number, number]> = isSnowMap
    ? [
        [h * 0.12, h * 0.32, 0.44, r * 1.18, 0.0, 0.14, 0.62],
        [h * 0.34, h * 0.30, 0.40, r * 0.96, 0.38, 0.30, 0.78],
        [h * 0.55, h * 0.28, 0.32, r * 0.72, 0.16, 0.48, 0.94],
        [h * 0.74, h * 0.28, 0.12, r * 0.46, 0.54, 0.66, 0.99],
      ]
    : [
        [h * 0.12, h * 0.32, 0.44, r * 1.18, 0.0, 0.02, 0.44],
        [h * 0.34, h * 0.30, 0.40, r * 0.96, 0.38, 0.18, 0.66],
        [h * 0.55, h * 0.28, 0.32, r * 0.72, 0.16, 0.38, 0.86],
        [h * 0.74, h * 0.28, 0.12, r * 0.46, 0.54, 0.60, 0.99],
      ];

  for (let i = 0; i < tiers.length; i++) {
    const [by, ch, topRatio, rad, rotY, v0, v1] = tiers[i]!;
    const tier = new CylinderGeometry(rad * topRatio, rad, ch, 9, 1);
    remapUv(tier, 0, v0, 1, v1);
    mapStaticAtlasTile(tier, pineAtlasCol, pineAtlasRow);
    if (isSnowMap) {
      remapTopFaceToAtlasTile(tier, 2, 3);
    }
    tier.rotateY(rotY);
    tier.translate(o.x, by + ch * 0.5, o.z);
    pineBucket.push(tier);
  }
}

/**
 * South Port Giant Industrial Blue Gantry Crane Pillar (`gantry_pillar`).
 * Batched directly into staticWorldAtlas tall/props buckets (0 extra materials / DC overhead!).
 */
function addGantryPillarGeometry(
  o: ObstacleBox,
  tallBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
): void {
  const w = Math.max(0.75, o.halfW * 2);
  const d = Math.max(0.75, o.halfD * 2);
  const h = Math.max(3.6, o.height);

  // Heavy concrete harbor footing plinth
  tallBucket.push(makeStaticAtlasBox(w + 0.3, 0.42, d + 0.3, o.x, 0.21, o.z, 2, 0));
  // Yellow/black industrial safety warning collar at base
  tallBucket.push(makeStaticAtlasCharPart(w + 0.08, 0.34, d + 0.08, o.x, 0.56, o.z, 1, 2));
  tallBucket.push(makeStaticAtlasCharPart(w + 0.10, 0.12, d + 0.10, o.x, 0.56, o.z, 3, 0));

  // Twin industrial blue steel A-frame / H-beam structural columns
  const legW = Math.max(0.28, w * 0.34);
  const legD = Math.max(0.28, d * 0.34);
  const spanX = Math.max(0.18, (w - legW) * 0.42);
  const spanZ = Math.max(0.18, (d - legD) * 0.42);
  if (w >= d) {
    tallBucket.push(makeStaticAtlasCharPart(legW, h - 0.5, d * 0.88, o.x - spanX, 0.5 + (h - 0.5) * 0.5, o.z, 3, 1));
    tallBucket.push(makeStaticAtlasCharPart(legW, h - 0.5, d * 0.88, o.x + spanX, 0.5 + (h - 0.5) * 0.5, o.z, 0, 2));
  } else {
    tallBucket.push(makeStaticAtlasCharPart(w * 0.88, h - 0.5, legD, o.x, 0.5 + (h - 0.5) * 0.5, o.z - spanZ, 3, 1));
    tallBucket.push(makeStaticAtlasCharPart(w * 0.88, h - 0.5, legD, o.x, 0.5 + (h - 0.5) * 0.5, o.z + spanZ, 0, 2));
  }

  // Horizontal mid-braces & heavy overhead crane girder crown
  tallBucket.push(makeStaticAtlasCharPart(w + 0.16, 0.26, d + 0.16, o.x, h * 0.52, o.z, 0, 2));
  tallBucket.push(makeStaticAtlasCharPart(w + 0.42, 0.52, d + 0.42, o.x, h + 0.12, o.z, 3, 1));
  // Dark steel diagonal truss gusset & bolted cap
  darkMetalBucket.push(makeStaticAtlasBox(w * 0.9, 0.22, d * 0.9, o.x, h * 0.78, o.z, 2, 1, 0, 0, 0.42));
  darkMetalBucket.push(makeStaticAtlasBox(w + 0.48, 0.14, d + 0.48, o.x, h + 0.42, o.z, 2, 1));
}

/**
 * Connects nearby paired `gantry_pillar` legs with an iconic overhead blue harbor crane bridge beam
 * (automatically inherits foreground Bayer peek dither so players walk cleanly underneath!).
 */
function addGantryBridgeSpans(
  pillars: readonly ObstacleBox[],
  tallBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
): void {
  const used = new Set<number>();
  for (let i = 0; i < pillars.length; i++) {
    if (used.has(i)) continue;
    const a = pillars[i]!;
    let bestJ = -1;
    let bestDist = Infinity;
    for (let j = i + 1; j < pillars.length; j++) {
      if (used.has(j)) continue;
      const b = pillars[j]!;
      const dx = Math.abs(a.x - b.x);
      const dz = Math.abs(a.z - b.z);
      const alignedX = dz < 3.0 && dx >= 4.0 && dx <= 24.0;
      const alignedZ = dx < 3.0 && dz >= 4.0 && dz <= 24.0;
      if (alignedX || alignedZ) {
        const dist = Math.hypot(dx, dz);
        if (dist < bestDist) {
          bestDist = dist;
          bestJ = j;
        }
      }
    }
    if (bestJ === -1) continue;
    used.add(i);
    used.add(bestJ);
    const b = pillars[bestJ]!;
    const mx = (a.x + b.x) * 0.5;
    const mz = (a.z + b.z) * 0.5;
    const beamY = Math.max(4.45, Math.max(a.height, b.height) + 0.22);
    const dx = Math.abs(a.x - b.x);
    const dz = Math.abs(a.z - b.z);
    if (dx >= dz) {
      const span = dx + a.halfW + b.halfW + 1.4;
      tallBucket.push(makeStaticAtlasCharPart(span, 0.58, 0.72, mx, beamY, mz, 3, 1));
      tallBucket.push(makeStaticAtlasCharPart(span + 0.4, 0.18, 0.86, mx, beamY + 0.36, mz, 0, 2));
      tallBucket.push(makeStaticAtlasCharPart(1.35, 0.42, 0.96, mx, beamY - 0.18, mz, 1, 2));
      darkMetalBucket.push(makeStaticAtlasBox(span - 0.4, 0.14, 0.34, mx, beamY - 0.34, mz, 2, 1));
    } else {
      const span = dz + a.halfD + b.halfD + 1.4;
      tallBucket.push(makeStaticAtlasCharPart(0.72, 0.58, span, mx, beamY, mz, 3, 1));
      tallBucket.push(makeStaticAtlasCharPart(0.86, 0.18, span + 0.4, mx, beamY + 0.36, mz, 0, 2));
      tallBucket.push(makeStaticAtlasCharPart(0.96, 0.42, 1.35, mx, beamY - 0.18, mz, 1, 2));
      darkMetalBucket.push(makeStaticAtlasBox(0.34, 0.14, span - 0.4, mx, beamY - 0.34, mz, 2, 1));
    }
  }
}

/**
 * Lightweight alpha-tested see-through chain-link fence (`chain_fence`):
 * Single double-sided quad per fence segment (2 tris!) + 2 slender end posts & top bar in darkMetalBucket.
 */
function addChainFenceGeometry(
  o: ObstacleBox,
  fenceBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
): void {
  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = Math.max(1.6, o.height);
  const alongX = w >= d;
  const len = alongX ? w : d;

  const panel = new PlaneGeometry(len, h);
  scaleUv(panel, Math.max(1, Math.round(len / 1.4)), Math.max(1, Math.round(h / 1.4)));
  if (!alongX) {
    panel.rotateY(Math.PI * 0.5);
  }
  panel.translate(o.x, h * 0.5, o.z);
  fenceBucket.push(panel);

  // Only 2 slender end posts + 1 thin top rail (zero high-poly picket spam!)
  const postW = 0.10;
  if (alongX) {
    darkMetalBucket.push(makeStaticAtlasBox(postW, h + 0.1, postW, o.x - o.halfW + 0.05, (h + 0.1) * 0.5, o.z, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(postW, h + 0.1, postW, o.x + o.halfW - 0.05, (h + 0.1) * 0.5, o.z, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(len, 0.08, 0.08, o.x, h, o.z, 2, 1));
  } else {
    darkMetalBucket.push(makeStaticAtlasBox(postW, h + 0.1, postW, o.x, (h + 0.1) * 0.5, o.z - o.halfD + 0.05, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(postW, h + 0.1, postW, o.x, (h + 0.1) * 0.5, o.z + o.halfD - 0.05, 2, 1));
    darkMetalBucket.push(makeStaticAtlasBox(0.08, 0.08, len, o.x, h, o.z, 2, 1));
  }
}

/**
 * Desert Depot Gas Station Canopy Pillar & Fuel Pump Dispenser (`fuel_canopy`).
 * Red-and-white striped rusted steel column + retro fuel dispenser batched into staticWorldAtlas.
 */
function addFuelCanopyGeometry(
  o: ObstacleBox,
  tallBucket: BufferGeometry[],
  darkMetalBucket: BufferGeometry[],
): void {
  const w = Math.max(0.65, o.halfW * 2);
  const d = Math.max(0.65, o.halfD * 2);
  const h = Math.max(2.6, o.height);

  // Concrete pump island curb base
  tallBucket.push(makeStaticAtlasBox(w + 0.24, 0.22, d + 0.24, o.x, 0.11, o.z, 2, 0));

  // Red & white striped weathered fuel canopy support column
  const colW = Math.min(w * 0.72, 0.62);
  const colD = Math.min(d * 0.72, 0.62);
  tallBucket.push(makeStaticAtlasCharPart(colW, h * 0.34, colD, o.x, 0.22 + h * 0.17, o.z, 0, 3));
  tallBucket.push(makeStaticAtlasCharPart(colW, h * 0.34, colD, o.x, 0.22 + h * 0.51, o.z, 3, 3));
  tallBucket.push(makeStaticAtlasCharPart(colW, h * 0.30, colD, o.x, 0.22 + h * 0.83, o.z, 0, 3));
  // Rusted canopy steel capital collar meeting the Bayer-faded RoofZone overhead
  tallBucket.push(makeStaticAtlasBox(colW + 0.24, 0.24, colD + 0.24, o.x, h - 0.05, o.z, 1, 0));

  // If footprint is wide enough for a fuel island (>= 1.2m), add twin retro red/silver gas pumps!
  if (Math.max(w, d) >= 1.2) {
    const alongX = w >= d;
    const pumpOff = Math.max(w, d) * 0.28;
    for (let side = -1; side <= 1; side += 2) {
      const px = alongX ? o.x + side * pumpOff : o.x;
      const pz = alongX ? o.z : o.z + side * pumpOff;
      tallBucket.push(makeStaticAtlasCharPart(0.54, 1.28, 0.42, px, 0.84, pz, 0, 3));
      tallBucket.push(makeStaticAtlasCharPart(0.42, 0.34, 0.46, px, 1.18, pz, 1, 3));
      tallBucket.push(makeStaticAtlasCharPart(0.58, 0.12, 0.46, px, 1.52, pz, 3, 3));
      darkMetalBucket.push(makeStaticAtlasBox(0.10, 0.52, 0.10, px + 0.30, 0.96, pz, 2, 1));
    }
  }
}

/**
 * Snow Outpost Warm Campfire Ring (`campfire`): low stone ring + crossed charred logs (0 extra DC!).
 * Animated flickering pixel flames are rendered by GooseRenderer's pooled campfireFlameInst.
 */
function addCampfireGeometry(
  o: ObstacleBox,
  propsBucket: BufferGeometry[],
): void {
  const rad = clampVal(Math.max(o.halfW, o.halfD) * 0.72, 0.42, 0.88);
  const stones = 6;
  for (let i = 0; i < stones; i++) {
    const ang = (i / stones) * Math.PI * 2;
    const sx = o.x + Math.cos(ang) * rad;
    const sz = o.z + Math.sin(ang) * rad;
    propsBucket.push(makeStaticAtlasBox(0.28, 0.20, 0.24, sx, 0.10, sz, 2, 0, 0, -ang, 0));
  }
  // 3 crossed timber firewood logs
  propsBucket.push(makeStaticAtlasCharPart(rad * 1.45, 0.14, 0.16, o.x, 0.12, o.z, 2, 1, 0.08, 0.25, 0.12));
  propsBucket.push(makeStaticAtlasCharPart(rad * 1.45, 0.14, 0.16, o.x, 0.14, o.z, 2, 3, -0.06, 1.32, -0.10));
  propsBucket.push(makeStaticAtlasCharPart(rad * 1.35, 0.13, 0.15, o.x, 0.16, o.z, 2, 1, 0.05, 2.40, 0.08));
}

function clampVal(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Shared capsule-ray Bayer 4x4 foreground peek dither (T-P0-3 / V5):
 * - Two strict foreground guards prevent ANY false noise specks on unoccluded south/north wall tops:
 *   1) Projection parameter peekT strictly in (0.14, 0.90)
 *   2) Fragment strictly between camera (+Z) and goose: vPeekWorldPos.z > uPeekPlayerPos.z + 0.18
 * - Generous clean 100% cutout core radius 0.86, crisp outer Bayer transition 0.86..1.32 (zero dirty bottom)
 * - Shared across tall walls, containers, bus AND Hideout stash awning canopy!
 */
export function attachPlayerPeekDither(
  mat: MeshStandardMaterial,
  playerPosUniform?: { value: Vector3 },
  camPosUniform?: { value: Vector3 },
): MeshStandardMaterial {
  if (!playerPosUniform) return mat;
  const fallbackCamUniform = camPosUniform ?? { value: new Vector3(0, 18.4, 15.4) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPeekPlayerPos = playerPosUniform;
    shader.uniforms.uPeekCamPos = fallbackCamUniform;
    shader.vertexShader =
      `varying vec3 vPeekWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvec4 peekWp = modelMatrix * vec4(transformed, 1.0);\nvPeekWorldPos = peekWp.xyz;\n`,
      );
    shader.fragmentShader =
      `uniform vec3 uPeekPlayerPos;\nuniform vec3 uPeekCamPos;\nvarying vec3 vPeekWorldPos;\n` +
      `float peekBayer4(vec2 cell) {\n` +
      `  int x = int(mod(cell.x, 4.0));\n` +
      `  int y = int(mod(cell.y, 4.0));\n` +
      `  int idx = y * 4 + x;\n` +
      `  if (idx == 0) return 0.03125; if (idx == 1) return 0.53125; if (idx == 2) return 0.15625; if (idx == 3) return 0.65625;\n` +
      `  if (idx == 4) return 0.78125; if (idx == 5) return 0.28125; if (idx == 6) return 0.90625; if (idx == 7) return 0.40625;\n` +
      `  if (idx == 8) return 0.21875; if (idx == 9) return 0.71875; if (idx == 10) return 0.09375; if (idx == 11) return 0.59375;\n` +
      `  if (idx == 12) return 0.96875; if (idx == 13) return 0.46875; if (idx == 14) return 0.84375; return 0.34375;\n` +
      `}\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>\n` +
          `if (vPeekWorldPos.z > uPeekPlayerPos.z + 0.16) {\n` +
          `  vec3 peekTarget = uPeekPlayerPos + vec3(0.0, 0.66, 0.0);\n` +
          `  vec3 peekSeg = peekTarget - uPeekCamPos;\n` +
          `  float peekSegLenSq = max(dot(peekSeg, peekSeg), 0.0001);\n` +
          `  float peekT = dot(vPeekWorldPos - uPeekCamPos, peekSeg) / peekSegLenSq;\n` +
          `  if (peekT > 0.12 && peekT < 0.965) {\n` +
          `    vec3 peekClosest = uPeekCamPos + peekSeg * peekT;\n` +
          `    float distToRay = length(vPeekWorldPos - peekClosest);\n` +
          `    if (distToRay < 1.42) {\n` +
          `      float hole = distToRay < 0.98 ? 1.0 : (1.0 - smoothstep(0.98, 1.42, distToRay));\n` +
          `      if (hole >= 0.999 || hole > peekBayer4(floor(gl_FragCoord.xy * 0.25))) discard;\n` +
          `    }\n` +
          `  }\n` +
          `}\n`,
      );
  };
  mat.customProgramCacheKey = () => 'goose-peek-dither-capsule-v2';
  return mat;
}

export function buildStaticWorld(
  map: MapDef,
  textures: PixelTextureBank,
  playerPosUniform?: { value: Vector3 },
  camPosUniform?: { value: Vector3 },
  staticAtlasOverride?: CanvasTexture,
): StaticWorldBuild {
  const group = new Group();
  group.name = 'static_world';

  // Unified 256x256 POT biome-specific staticWorldAtlas batching (<= 3 static DC on ALL 4 raid maps, 1 Shadow DC!):
  // 1) tallShadowBucket: major buildings, walls, shipping containers, bus, gantry crane & fuel canopy (castShadow = true, Bayer peek dither)
  // 2) propsBucket: low cover (sandbags, cargo stacks), dark metal trim, campfires & pine trees (castShadow = false)
  // 3) chainFenceBucket: alpha-tested see-through diamond wire fence (castShadow = false)
  const tallShadowBucket: BufferGeometry[] = [];
  const propsBucket: BufferGeometry[] = [];
  const chainFenceBucket: BufferGeometry[] = [];
  const gantryPillars: ObstacleBox[] = [];

  const isSnowMap = map.id === 'snow_outpost';
  const useBiomeCap = map.id === 'snow_outpost' || map.id === 'desert_depot' || map.id === 'freight_yard';
  const innerPineCol = isSnowMap ? 3 : 2;
  const innerPineRow = 2;
  const outerPineCol = isSnowMap ? 1 : 0;
  const outerPineRow = 3;

  for (let i = 0; i < map.obstacles.length; i++) {
    const o = map.obstacles[i]!;
    switch (o.kind) {
      case 'container_yellow':
        addContainerGeometry(o, 0, tallShadowBucket, propsBucket, isSnowMap);
        break;
      case 'container_rust':
        addContainerGeometry(o, 1, tallShadowBucket, propsBucket, isSnowMap);
        break;
      case 'bus_teal':
        addBusGeometry(o, tallShadowBucket, propsBucket);
        break;
      case 'concrete_wall':
        addConcreteWallGeometry(o, tallShadowBucket, useBiomeCap);
        break;
      case 'brick_wall':
        addBrickWallGeometry(o, tallShadowBucket, tallShadowBucket, useBiomeCap);
        break;
      case 'sandbag':
        addSandbagGeometry(o, propsBucket);
        break;
      case 'cargo_stack':
        addCargoStackGeometry(o, propsBucket, isSnowMap);
        break;
      case 'pine_tree':
        addPineTreeGeometry(o, propsBucket, propsBucket, innerPineCol, innerPineRow, isSnowMap);
        break;
      case 'gantry_pillar':
        gantryPillars.push(o);
        addGantryPillarGeometry(o, tallShadowBucket, propsBucket);
        break;
      case 'chain_fence':
        addChainFenceGeometry(o, chainFenceBucket, propsBucket);
        break;
      case 'fuel_canopy':
        addFuelCanopyGeometry(o, tallShadowBucket, propsBucket);
        break;
      case 'campfire':
        addCampfireGeometry(o, propsBucket);
        break;
    }
  }

  if (gantryPillars.length >= 2) {
    addGantryBridgeSpans(gantryPillars, tallShadowBucket, propsBucket);
  }

  // Adaptive outer receding pine-woods framing outside perimeter walls (V4).
  // South Port (harbor sea) and Desert Depot (red-earth dunes) strictly omit outer pine trees!
  const hw = map.width * 0.5;
  const hd = map.depth * 0.5;
  const skipOuterPines = map.id === 'freight_yard' || map.id === 'desert_depot';
  const outerPines: Array<readonly [number, number, number]> = [];
  if (!skipOuterPines) {
    if (map.mode === 'hideout') {
      outerPines.push(
        [-hw - 2.4, -hd + 1.5, 3.2],
        [-hw - 3.6, 0.6, 3.6],
        [-hw - 2.2, hd - 1.2, 3.1],
        [hw + 2.5, -hd + 1.8, 3.4],
        [hw + 3.4, 1.2, 3.2],
        [hw + 2.4, hd - 1.5, 3.5],
        [-4.6, -hd - 2.6, 3.5],
        [4.8, -hd - 2.8, 3.7],
        [-5.2, hd + 2.6, 3.2],
        [5.4, hd + 2.8, 3.4],
      );
    } else {
      // Adaptive perimeter pine framing for raid maps up to 88m x 64m (capped <= 22 trees for strict Tri budget)
      const spanX = Math.max(12, map.width - 6);
      const spanZ = Math.max(12, map.depth - 6);
      const westCount = map.depth >= 56 ? 7 : 6;
      const northCount = map.width >= 72 ? 6 : 5;
      const eastCount = map.depth >= 56 ? 5 : 4;
      const southCount = map.width >= 72 ? 4 : 3;
      for (let i = 0; i < westCount; i++) {
        const zPos = -hd + 3.2 + (i / Math.max(1, westCount - 1)) * spanZ;
        outerPines.push([-hw - (i % 2 === 0 ? 2.6 : 4.1), zPos, 3.4 + (i % 3) * 0.3]);
      }
      for (let i = 0; i < northCount; i++) {
        const xPos = -hw + 5.0 + (i / Math.max(1, northCount - 1)) * spanX;
        outerPines.push([xPos, -hd - (i % 2 === 0 ? 2.7 : 3.2), 3.6 + (i % 2) * 0.35]);
      }
      for (let i = 0; i < eastCount; i++) {
        const zPos = -hd + 4.2 + (i / Math.max(1, eastCount - 1)) * spanZ;
        outerPines.push([hw + (i % 2 === 0 ? 2.8 : 3.5), zPos, 3.5 + (i % 2) * 0.35]);
      }
      for (let i = 0; i < southCount; i++) {
        const xPos = -hw + 7.5 + (i / Math.max(1, southCount - 1)) * (spanX - 5);
        outerPines.push([xPos, hd + 2.9 + (i % 2) * 0.3, 3.6]);
      }
    }
  }

  for (let i = 0; i < outerPines.length; i++) {
    const [px, pz, ph] = outerPines[i]!;
    addPineTreeGeometry(
      {
        id: `outer_pine_${i}`,
        kind: 'pine_tree',
        material: 'wood',
        x: px,
        z: pz,
        halfW: 0.95,
        halfD: 0.95,
        height: ph,
        blocksSight: false,
        blocksBullet: false,
        blocksMove: false,
      },
      propsBucket,
      propsBucket,
      outerPineCol,
      outerPineRow,
      isSnowMap,
    );
  }

  const disposables: Array<{ dispose: () => void }> = [];
  const worldAtlas = staticAtlasOverride ?? textures.staticWorldAtlas;

  const addBatch = (
    name: string,
    geos: BufferGeometry[],
    mat: MeshStandardMaterial,
    castShadow: boolean,
    receiveShadow: boolean,
    renderOrder = 1,
  ): void => {
    if (geos.length === 0) return;
    const merged = mergeGeometries(geos);
    const mesh = new Mesh(merged, mat);
    mesh.name = name;
    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;
    mesh.renderOrder = renderOrder;
    group.add(mesh);
    disposables.push(merged, mat);
  };

  const withPeek = (mat: MeshStandardMaterial): MeshStandardMaterial =>
    attachPlayerPeekDither(mat, playerPosUniform, camPosUniform);

  // 1. Primary Tall Architecture & Containers (1 Main DC + 1 Shadow DC, Bayer foreground peek dither)
  addBatch(
    'batch_static_tall',
    tallShadowBucket,
    withPeek(
      new MeshStandardMaterial({
        map: worldAtlas,
        roughness: 0.80,
        metalness: 0.12,
      }),
    ),
    true,
    true,
  );

  // 2. Low Cover, Pine Foliage, Dark Metal Trim & Campfire Rings (1 Main DC + 0 Shadow DC)
  addBatch(
    'batch_static_props',
    propsBucket,
    new MeshStandardMaterial({
      map: worldAtlas,
      roughness: 0.88,
      metalness: 0.08,
    }),
    false,
    true,
  );

  // 3. Alpha-tested see-through chain-link fence (single batched Draw Call, zero shadow cost!)
  addBatch(
    'batch_chain_fence',
    chainFenceBucket,
    new MeshStandardMaterial({
      map: textures.chainFence,
      alphaTest: 0.5,
      side: DoubleSide,
      roughness: 0.58,
      metalness: 0.42,
    }),
    false,
    false,
    2,
  );

  return {
    group,
    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i]!.dispose();
      }
    },
  };
}

// ============================================================================
// 4x4 Bayer Dither-Fade Roofs (Zero Transparency Sorting Artifacts!)
// ============================================================================

export interface RoofRig {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  mesh: Mesh;
  uniforms: { uFade: { value: number } };
  currentFade: number;
  dispose: () => void;
}

export function buildRoofRigs(
  roofZones: readonly RoofZone[],
  textures: PixelTextureBank,
  mapId?: MapId,
): RoofRig[] {
  const rigs: RoofRig[] = [];

  for (let i = 0; i < roofZones.length; i++) {
    const rz = roofZones[i]!;
    // P1-8: Gantry crane bridge beams are rendered directly by addGantryBridgeSpans (no floating felt roof/AC box!)
    if (rz.id.includes('gantry')) continue;
    const w = rz.maxX - rz.minX;
    const d = rz.maxZ - rz.minZ;
    const cx = (rz.minX + rz.maxX) * 0.5;
    const cz = (rz.minZ + rz.maxZ) * 0.5;
    const isFuelCanopy = rz.id.includes('canopy') || rz.id.includes('fuel');

    const parts: BufferGeometry[] = [];
    // Main roof slab (gas-station canopy gets wider overhanging fascia edge, buildings get parapet + vent)
    const slab = makeTransformedBox(
      w + (isFuelCanopy ? 0.55 : 0.24),
      isFuelCanopy ? 0.32 : 0.2,
      d + (isFuelCanopy ? 0.55 : 0.24),
      cx,
      rz.roofY + (isFuelCanopy ? 0.16 : 0.1),
      cz,
    );
    scaleUv(slab, Math.max(1, Math.round(w / 2.2)), Math.max(1, Math.round(d / 2.2)));
    parts.push(slab);
    if (isFuelCanopy) {
      // Crisp gas-station red-white overhanging fascia trim band
      parts.push(makeTransformedBox(w + 0.62, 0.36, 0.18, cx, rz.roofY + 0.18, rz.minZ - 0.24));
      parts.push(makeTransformedBox(w + 0.62, 0.36, 0.18, cx, rz.roofY + 0.18, rz.maxZ + 0.24));
      parts.push(makeTransformedBox(0.18, 0.36, d + 0.48, rz.minX - 0.24, rz.roofY + 0.18, cz));
      parts.push(makeTransformedBox(0.18, 0.36, d + 0.48, rz.maxX + 0.24, rz.roofY + 0.18, cz));
    } else {
      // Raised parapet rim along 4 edges
      parts.push(makeTransformedBox(w + 0.28, 0.24, 0.22, cx, rz.roofY + 0.22, rz.minZ - 0.02));
      parts.push(makeTransformedBox(w + 0.28, 0.24, 0.22, cx, rz.roofY + 0.22, rz.maxZ + 0.02));
      parts.push(makeTransformedBox(0.22, 0.24, d, rz.minX - 0.02, rz.roofY + 0.22, cz));
      parts.push(makeTransformedBox(0.22, 0.24, d, rz.maxX + 0.02, rz.roofY + 0.22, cz));
      // Rooftop vent box
      parts.push(makeTransformedBox(1.2, 0.42, 0.95, cx + w * 0.22, rz.roofY + 0.4, cz - d * 0.15));
    }

    const merged = mergeGeometries(parts);
    const uniforms = { uFade: { value: 0.0 } };

    // Biome-authentic roof deck skin (+0 extra DC!): snow_outpost cabins carry real snow blankets!
    const isSnowCabin = !isFuelCanopy && mapId === 'snow_outpost';
    const roofColorHex = isFuelCanopy
      ? 0xffffff
      : mapId === 'snow_outpost'
        ? 0xeef6fd
        : mapId === 'desert_depot'
          ? 0xd4aa7c
          : mapId === 'freight_yard'
            ? 0x8ea9c4
            : 0xffffff;
    const mat = new MeshStandardMaterial({
      map: isFuelCanopy ? textures.fuelCanopy : isSnowCabin ? textures.snowFloor : textures.roofFelt,
      color: roofColorHex,
      roughness: isFuelCanopy ? 0.72 : isSnowCabin ? 0.92 : 0.88,
      metalness: isFuelCanopy ? 0.16 : isSnowCabin ? 0.02 : 0.08,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uFade = uniforms.uFade;
      shader.fragmentShader =
        `uniform float uFade;\n` +
        `float bayer4x4(vec2 p) {\n` +
        `  vec2 c = mod(floor(p * 0.5), 4.0);\n` +
        `  int x = int(c.x);\n` +
        `  int y = int(c.y);\n` +
        `  int idx = y * 4 + x;\n` +
        `  if (idx == 0) return 0.0 / 16.0;\n` +
        `  if (idx == 1) return 8.0 / 16.0;\n` +
        `  if (idx == 2) return 2.0 / 16.0;\n` +
        `  if (idx == 3) return 10.0 / 16.0;\n` +
        `  if (idx == 4) return 12.0 / 16.0;\n` +
        `  if (idx == 5) return 4.0 / 16.0;\n` +
        `  if (idx == 6) return 14.0 / 16.0;\n` +
        `  if (idx == 7) return 6.0 / 16.0;\n` +
        `  if (idx == 8) return 3.0 / 16.0;\n` +
        `  if (idx == 9) return 11.0 / 16.0;\n` +
        `  if (idx == 10) return 1.0 / 16.0;\n` +
        `  if (idx == 11) return 9.0 / 16.0;\n` +
        `  if (idx == 12) return 15.0 / 16.0;\n` +
        `  if (idx == 13) return 7.0 / 16.0;\n` +
        `  if (idx == 14) return 13.0 / 16.0;\n` +
        `  return 5.0 / 16.0;\n` +
        `}\n` +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>\n` +
            `if (uFade > 0.001 && uFade >= bayer4x4(gl_FragCoord.xy) + 0.001) discard;\n`,
        );
    };
    mat.customProgramCacheKey = () => 'bayer-roof-fade-v1';

    const mesh = new Mesh(merged, mat);
    mesh.name = `roof_${rz.id}`;
    // P0-7: Roof slabs disable castShadow (walls in batch_static_tall + baked ground AO provide building shadows => saves 2-3 Shadow DC!)
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;

    rigs.push({
      id: rz.id,
      minX: rz.minX,
      maxX: rz.maxX,
      minZ: rz.minZ,
      maxZ: rz.maxZ,
      mesh,
      uniforms,
      currentFade: 0,
      dispose() {
        merged.dispose();
        mat.dispose();
      },
    });
  }

  return rigs;
}

// ============================================================================
// Swingable Industrial Iron Doors
// ============================================================================

export interface DoorRig {
  id: string;
  root: Group;
  hinge: Group;
  axis: 'x' | 'z';
  lockBadge: Mesh | null;
  dispose: () => void;
}

export function buildDoorRig(door: DoorEntity, textures: PixelTextureBank): DoorRig {
  const root = new Group();
  root.name = `door_${door.id}`;
  root.position.set(door.x, 0, door.z);

  const hinge = new Group();
  const w = door.halfW * 2;
  const d = door.halfD * 2;
  const h = door.height;

  let leafGeo: BufferGeometry;
  if (door.axis === 'z') {
    // Door spans along Z; place hinge at -halfD so it swings cleanly inward (+X)
    hinge.position.set(0, 0, -door.halfD);
    leafGeo = makeTransformedBox(Math.max(0.18, w), h, d, 0, h * 0.5, door.halfD);
  } else {
    hinge.position.set(-door.halfW, 0, 0);
    leafGeo = makeTransformedBox(w, h, Math.max(0.18, d), door.halfW, h * 0.5, 0);
  }

  const mat = new MeshStandardMaterial({
    map: textures.ironDoor,
    roughness: 0.55,
    metalness: 0.42,
  });
  const mesh = new Mesh(leafGeo, mat);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  hinge.add(mesh);
  root.add(hinge);

  // Prominent golden vault lock clasp & top frame trim for key-locked doors (hidden once unlocked!)
  let lockBadge: Mesh | null = null;
  let lockGeo: BufferGeometry | null = null;
  let lockMat: MeshStandardMaterial | null = null;
  if (door.lockedKeyId) {
    const lockParts: BufferGeometry[] = [];
    if (door.axis === 'z') {
      // Top gold vault header bar + heavy twin-sided golden padlock clasp
      lockParts.push(makeTransformedBox(Math.max(0.32, w + 0.14), 0.18, d + 0.12, 0, h + 0.06, 0));
      lockParts.push(makeTransformedBox(Math.max(0.38, w + 0.22), 0.44, 0.36, 0, h * 0.52, 0));
      lockParts.push(makeTransformedBox(Math.max(0.28, w + 0.14), 0.24, 0.22, 0, h * 0.52 + 0.30, 0));
    } else {
      lockParts.push(makeTransformedBox(w + 0.12, 0.18, Math.max(0.32, d + 0.14), 0, h + 0.06, 0));
      lockParts.push(makeTransformedBox(0.36, 0.44, Math.max(0.38, d + 0.22), 0, h * 0.52, 0));
      lockParts.push(makeTransformedBox(0.22, 0.24, Math.max(0.28, d + 0.14), 0, h * 0.52 + 0.30, 0));
    }
    lockGeo = mergeGeometries(lockParts);
    lockMat = new MeshStandardMaterial({
      color: new Color(0xffd24c),
      emissive: new Color(0xc78414),
      emissiveIntensity: 0.52,
      roughness: 0.32,
      metalness: 0.48,
    });
    lockBadge = new Mesh(lockGeo, lockMat);
    lockBadge.name = `door_lock_${door.id}`;
    lockBadge.castShadow = false;
    lockBadge.receiveShadow = false;
    lockBadge.renderOrder = 2;
    lockBadge.visible = !door.unlocked && !door.open;
    root.add(lockBadge);
  }

  return {
    id: door.id,
    root,
    hinge,
    axis: door.axis,
    lockBadge,
    dispose() {
      leafGeo.dispose();
      mat.dispose();
      lockGeo?.dispose();
      lockMat?.dispose();
    },
  };
}

// ============================================================================
// Unified 2-DC Instanced Loot Containers (1 Base InstancedMesh + 1 Lid InstancedMesh)
// Differentiated cleanly via per-instance scale + instanceColor (wood/toolbox/military/safe)
// ============================================================================

export interface UnifiedContainerGeometries {
  baseGeo: BufferGeometry;
  lidGeo: BufferGeometry;
}

export interface ContainerVisualSpec {
  sx: number;
  sy: number;
  sz: number;
  lidSy: number;
  hingeY: number;
  hingeZ: number;
  maxOpenRad: number;
  baseHex: number;
  lidHex: number;
}

export const CONTAINER_VISUAL_SPECS: Record<ContainerKind, ContainerVisualSpec> = {
  wood_crate: {
    sx: 0.94,
    sy: 1.0,
    sz: 1.0,
    lidSy: 1.0,
    hingeY: 0.56,
    hingeZ: -0.36,
    maxOpenRad: -1.78,
    baseHex: 0xc88d52,
    lidHex: 0xd69b5e,
  },
  toolbox: {
    sx: 0.84,
    sy: 0.78,
    sz: 0.70,
    lidSy: 1.15,
    hingeY: 0.44,
    hingeZ: -0.252,
    maxOpenRad: -1.85,
    baseHex: 0xdc4438,
    lidHex: 0xea5a4e,
  },
  military_box: {
    sx: 1.12,
    sy: 1.0,
    sz: 0.92,
    lidSy: 1.18,
    hingeY: 0.56,
    hingeZ: -0.331,
    maxOpenRad: -1.68,
    baseHex: 0x66844e,
    lidHex: 0x76945c,
  },
  safe: {
    sx: 0.92,
    sy: 1.82,
    sz: 1.14,
    lidSy: 1.35,
    hingeY: 1.02,
    hingeZ: -0.41,
    maxOpenRad: -1.65,
    baseHex: 0x7e7a6a,
    lidHex: 0x9c9272,
  },
};

export function buildUnifiedContainerGeometries(): UnifiedContainerGeometries {
  // Unit-scaled open-top beveled supply crate base (1.0 x 0.56 x 0.72) with crisp rim walls & interior floor
  const baseParts: BufferGeometry[] = [
    makeTransformedBox(0.98, 0.14, 0.72, 0, 0.07, 0),
    makeTransformedBox(0.98, 0.48, 0.10, 0, 0.32, 0.31),
    makeTransformedBox(0.98, 0.48, 0.10, 0, 0.32, -0.31),
    makeTransformedBox(0.10, 0.48, 0.52, 0.44, 0.32, 0),
    makeTransformedBox(0.10, 0.48, 0.52, -0.44, 0.32, 0),
    // Subtle inner tactical gear block so opened crates never look hollow
    makeTransformedBox(0.46, 0.14, 0.22, -0.06, 0.24, 0.03, 0.08, 0.32, 0.10),
  ];

  // Unit-scaled hinged lid pivoted at rear edge (z=0), extending +Z to 0.74
  const lidParts: BufferGeometry[] = [
    makeTransformedBox(1.02, 0.11, 0.74, 0, 0.055, 0.37),
    // Raised lid rib / handle clasp along top center
    makeTransformedBox(0.42, 0.05, 0.14, 0, 0.135, 0.37),
  ];

  return {
    baseGeo: mergeGeometries(baseParts),
    lidGeo: mergeGeometries(lidParts),
  };
}

// ============================================================================
// Hero Character: Grumpy White Goose (4-DC Batched Rig with Vertex-Color Dye)
// Local forward = +X (so root.rotation.y = -aimYaw matches core 0=+X, PI/2=+Z)
// Total rendered meshes = 4 (torso+pack+armor, head+neck+helmet, weapon, merged feet)
// ============================================================================

export interface PlayerGooseRig {
  root: Group;
  bodyPivot: Group;
  neckPivot: Group;
  helmetPivot: Group;
  torsoMesh: Mesh;
  headMesh: Mesh;
  weaponMesh: Mesh;
  feetMesh: Mesh;
  muzzleLocal: Vector3;
  material: MeshStandardMaterial;
  activeArmorTier: ArmorTier;
  applyAppearance: (cosmetic?: CosmeticLoadout, weaponId?: WeaponId, armorTier?: ArmorTier) => void;
  dispose: () => void;
}

const FEATHER_COLOR_HEX: Record<FeatherColorId, number> = {
  snow: 0xffffff,
  cream: 0xfbe5ac,
  charcoal: 0x626a75,
  gold_plume: 0xf7c948,
};

interface VertexColorMergedGeo {
  geo: BufferGeometry;
  featherVertexCount: number;
}

interface TintedAccentPart {
  geo: BufferGeometry;
  r: number;
  g: number;
  b: number;
}

function mergeFeatherAndAccentGeos(
  featherParts: BufferGeometry[],
  accentParts: BufferGeometry[],
  tintedAccentParts: TintedAccentPart[] = [],
): VertexColorMergedGeo {
  const featherMerged = mergeGeometries(featherParts);
  const featherVertexCount = featherMerged.getAttribute('position')?.count ?? 0;

  const extraGeos: BufferGeometry[] = [...accentParts];
  const tintedRanges: Array<{ start: number; count: number; r: number; g: number; b: number }> = [];

  // Pre-compute non-indexed vertex offsets for tinted accent parts before merging
  const plainAccentMerged = accentParts.length > 0 ? mergeGeometries(accentParts) : null;
  const plainAccentCount = plainAccentMerged?.getAttribute('position')?.count ?? 0;
  extraGeos.length = 0;
  if (plainAccentMerged) {
    extraGeos.push(plainAccentMerged);
  }

  let cursor = featherVertexCount + plainAccentCount;
  for (let i = 0; i < tintedAccentParts.length; i++) {
    const item = tintedAccentParts[i]!;
    const norm = mergeGeometries([item.geo]);
    const cnt = norm.getAttribute('position')?.count ?? 0;
    tintedRanges.push({ start: cursor, count: cnt, r: item.r, g: item.g, b: item.b });
    cursor += cnt;
    extraGeos.push(norm);
  }

  const combined =
    extraGeos.length > 0 ? mergeGeometries([featherMerged, ...extraGeos]) : featherMerged;
  const totalVerts = combined.getAttribute('position')?.count ?? 0;
  const colors = new Float32Array(totalVerts * 3);
  colors.fill(1.0);

  for (let i = 0; i < tintedRanges.length; i++) {
    const tr = tintedRanges[i]!;
    const end = Math.min(totalVerts, tr.start + tr.count);
    for (let v = tr.start; v < end; v++) {
      const p3 = v * 3;
      colors[p3] = tr.r;
      colors[p3 + 1] = tr.g;
      colors[p3 + 2] = tr.b;
    }
  }

  combined.setAttribute('color', new BufferAttribute(colors, 3));
  return { geo: combined, featherVertexCount };
}

const _goldBot = new Color(0xdc931d);
const _goldMid = new Color(0xf8cb45);
const _goldTop = new Color(0xfff1a6);
const _tintScratch = new Color();

function tintFeatherPrefix(entry: VertexColorMergedGeo, featherId: FeatherColorId): void {
  const attr = entry.geo.getAttribute('color') as BufferAttribute | undefined;
  if (!attr) return;
  const count = Math.min(entry.featherVertexCount, attr.count);

  if (featherId === 'gold_plume') {
    const pos = entry.geo.getAttribute('position') as BufferAttribute | undefined;
    if (pos && count > 0) {
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < count; i++) {
        const y = pos.getY(i);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      const span = Math.max(0.05, maxY - minY);
      for (let i = 0; i < count; i++) {
        const t = clampVal((pos.getY(i) - minY) / span, 0, 1);
        if (t < 0.52) {
          _tintScratch.copy(_goldBot).lerp(_goldMid, t / 0.52);
        } else {
          _tintScratch.copy(_goldMid).lerp(_goldTop, (t - 0.52) / 0.48);
        }
        attr.setXYZ(i, _tintScratch.r, _tintScratch.g, _tintScratch.b);
      }
      attr.needsUpdate = true;
      return;
    }
  }

  const hex = FEATHER_COLOR_HEX[featherId] ?? FEATHER_COLOR_HEX.snow;
  _tintScratch.setHex(hex);
  for (let i = 0; i < count; i++) {
    attr.setXYZ(i, _tintScratch.r, _tintScratch.g, _tintScratch.b);
  }
  attr.needsUpdate = true;
}

function applyTransformToParts(
  parts: BufferGeometry[],
  px: number,
  py: number,
  pz: number,
  rx: number,
  ry: number,
  rz: number,
): BufferGeometry[] {
  _pos.set(px, py, pz);
  _euler.set(rx, ry, rz);
  _quat.setFromEuler(_euler);
  _scale.set(1, 1, 1);
  _mat4.compose(_pos, _quat, _scale);
  for (let i = 0; i < parts.length; i++) {
    parts[i]!.applyMatrix4(_mat4);
  }
  return parts;
}

export function buildPlayerGooseRig(textures: PixelTextureBank): PlayerGooseRig {
  const root = new Group();
  root.name = 'player_goose';

  // Single shared charPalette material with vertexColors: feather vertices dye cleanly while
  // olive backpack, armor vests, orange beak/feet, helmets & weapons keep crisp native colors (+0 extra materials!).
  const material = new MeshStandardMaterial({
    map: textures.charPalette,
    vertexColors: true,
    roughness: 0.78,
    metalness: 0.06,
  });

  const bodyPivot = new Group();
  bodyPivot.position.set(0, 0.24, 0);
  root.add(bodyPivot);

  const makeTorsoFeatherParts = (): BufferGeometry[] => [
    makeCharPart(0.62, 0.44, 0.48, -0.02, 0.24, 0, 0, 0),
    makeCharPart(0.50, 0.52, 0.42, -0.01, 0.25, 0, 0, 0),
    makeCharPart(0.52, 0.38, 0.54, -0.02, 0.23, 0, 0, 0),
    makeCharPart(0.22, 0.18, 0.28, -0.34, 0.35, 0, 0, 0, 0, 0, 0.32),
    makeCharPart(0.16, 0.12, 0.18, -0.44, 0.44, 0, 0, 0, 0, 0, 0.45),
    makeCharPart(0.42, 0.28, 0.10, -0.06, 0.26, -0.28, 0, 0, 0, 0.08, -0.1),
    makeCharPart(0.42, 0.28, 0.10, -0.06, 0.26, 0.28, 0, 0, 0, -0.08, -0.1),
  ];

  const makePackParts = (): BufferGeometry[] => [
    makeCharPart(0.26, 0.36, 0.36, -0.32, 0.32, 0, 0, 1, 0, 0, 0.14),
    makeCharPart(0.10, 0.18, 0.28, -0.44, 0.28, 0, 0, 1, 0, 0, 0.14),
    makeCharPart(0.14, 0.06, 0.38, -0.24, 0.45, 0, 2, 1),
  ];

  const makeArmorParts = (tier: ArmorTier): BufferGeometry[] => {
    if (tier === 1) {
      // Tier 1: Olive-Green Light Kevlar Vest
      return [
        makeCharPart(0.56, 0.32, 0.56, 0.02, 0.26, 0, 1, 0),
        makeCharPart(0.22, 0.08, 0.54, 0.02, 0.44, 0, 0, 1),
        makeCharPart(0.06, 0.24, 0.34, 0.30, 0.27, 0, 3, 0),
      ];
    }
    if (tier === 2) {
      // Tier 2: Navy Tactical Plate Carrier Vest
      return [
        makeCharPart(0.60, 0.36, 0.58, 0.02, 0.27, 0, 0, 2),
        makeCharPart(0.28, 0.09, 0.58, 0.03, 0.46, 0, 3, 1),
        makeCharPart(0.08, 0.28, 0.38, 0.32, 0.28, 0, 3, 1),
        makeCharPart(0.09, 0.08, 0.14, 0.33, 0.36, -0.11, 1, 3),
        makeCharPart(0.09, 0.08, 0.14, 0.33, 0.36, 0.11, 1, 3),
      ];
    }
    if (tier === 3) {
      // Tier 3: Heavy Dark-Gold Juggernaut Armor Vest + Shoulder Pauldrons
      return [
        makeCharPart(0.64, 0.40, 0.62, 0.02, 0.28, 0, 1, 2),
        makeCharPart(0.32, 0.11, 0.68, 0.04, 0.47, 0, 1, 2),
        makeCharPart(0.10, 0.30, 0.42, 0.34, 0.28, 0, 1, 1),
        makeCharPart(0.12, 0.10, 0.46, 0.24, 0.47, 0, 1, 1),
        makeCharPart(0.08, 0.10, 0.18, 0.35, 0.32, 0, 1, 2),
      ];
    }
    return [];
  };

  // --- Mesh 1 (1 Main DC + 1 Shadow DC): Merged Torso + Backpack + Armor Tier (0..3) ---
  const torsoByArmor: Record<ArmorTier, VertexColorMergedGeo> = {
    0: mergeFeatherAndAccentGeos(makeTorsoFeatherParts(), makePackParts()),
    1: mergeFeatherAndAccentGeos(makeTorsoFeatherParts(), [...makePackParts(), ...makeArmorParts(1)]),
    2: mergeFeatherAndAccentGeos(makeTorsoFeatherParts(), [...makePackParts(), ...makeArmorParts(2)]),
    3: mergeFeatherAndAccentGeos(makeTorsoFeatherParts(), [...makePackParts(), ...makeArmorParts(3)]),
  };
  const torsoMesh = new Mesh(torsoByArmor[0].geo, material);
  torsoMesh.name = 'player_torso';
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoMesh.renderOrder = 1;
  bodyPivot.add(torsoMesh);

  // --- Mesh 2 (1 Main DC, 0 Shadow DC): Active Right-Hand Weapon (geometry swap) ---
  const weaponGeos: Record<WeaponId, BufferGeometry> = {
    short_rifle: mergeFeatherAndAccentGeos([], [
      makeCharPart(0.32, 0.11, 0.10, 0.14, 0.28, 0.31, 2, 1),
      makeCharPart(0.38, 0.12, 0.10, 0.36, 0.30, 0.31, 1, 1),
      makeCharPart(0.10, 0.19, 0.08, 0.44, 0.18, 0.31, 3, 0, 0, 0, 0.18),
      makeCharPart(0.46, 0.06, 0.06, 0.72, 0.32, 0.31, 1, 1),
      makeCharPart(0.08, 0.09, 0.06, 0.88, 0.35, 0.31, 3, 0),
    ]).geo,
    pump_shotgun: mergeFeatherAndAccentGeos([], [
      makeCharPart(0.24, 0.12, 0.11, 0.13, 0.25, 0.31, 2, 1, 0, 0, -0.24),
      makeCharPart(0.34, 0.14, 0.12, 0.35, 0.30, 0.31, 1, 1),
      makeCharPart(0.46, 0.085, 0.085, 0.68, 0.34, 0.31, 1, 1),
      makeCharPart(0.38, 0.07, 0.075, 0.62, 0.26, 0.31, 3, 0),
      makeCharPart(0.24, 0.10, 0.12, 0.64, 0.25, 0.31, 2, 1),
      makeCharPart(0.06, 0.06, 0.06, 0.89, 0.38, 0.31, 1, 2),
    ]).geo,
    smg: mergeFeatherAndAccentGeos([], [
      makeCharPart(0.20, 0.08, 0.08, 0.14, 0.28, 0.31, 1, 1),
      makeCharPart(0.32, 0.13, 0.10, 0.36, 0.30, 0.31, 1, 1),
      makeCharPart(0.08, 0.24, 0.07, 0.44, 0.15, 0.31, 3, 0),
      makeCharPart(0.26, 0.06, 0.06, 0.62, 0.31, 0.31, 3, 0),
      makeCharPart(0.06, 0.07, 0.06, 0.48, 0.38, 0.31, 1, 3),
    ]).geo,
    dmr: mergeFeatherAndAccentGeos([], [
      makeCharPart(0.34, 0.12, 0.10, 0.12, 0.27, 0.31, 2, 1),
      makeCharPart(0.42, 0.12, 0.10, 0.40, 0.30, 0.31, 1, 1),
      makeCharPart(0.09, 0.16, 0.08, 0.46, 0.19, 0.31, 3, 0),
      makeCharPart(0.64, 0.055, 0.055, 0.86, 0.32, 0.31, 1, 1),
      makeCharPart(0.26, 0.08, 0.08, 0.42, 0.40, 0.31, 3, 0),
      makeCharPart(0.06, 0.07, 0.09, 0.54, 0.40, 0.31, 3, 1),
    ]).geo,
  };
  const weaponMesh = new Mesh(weaponGeos.short_rifle, material);
  weaponMesh.name = 'player_weapon';
  weaponMesh.castShadow = false;
  weaponMesh.receiveShadow = true;
  weaponMesh.renderOrder = 1;
  bodyPivot.add(weaponMesh);

  // --- Mesh 3 (1 Main DC, 0 Shadow DC): Articulated S-Curve Long Neck + Face + Cocked Helmet ---
  const neckPivot = new Group();
  neckPivot.position.set(0.19, 0.45, 0);
  bodyPivot.add(neckPivot);

  const helmetPivot = new Group();
  helmetPivot.position.set(0.09, 0.75, 0.02);
  helmetPivot.rotation.set(0.244, 0, 0.12);
  neckPivot.add(helmetPivot);

  const makeNeckFeatherParts = (): BufferGeometry[] => [
    makeCharPart(0.18, 0.21, 0.18, 0.04, 0.09, 0, 0, 0, 0, 0, -0.20),
    makeCharPart(0.15, 0.25, 0.15, 0.01, 0.28, 0, 0, 0, 0, 0, 0.14),
    makeCharPart(0.15, 0.24, 0.15, 0.05, 0.47, 0, 0, 0, 0, 0, -0.12),
    makeCharPart(0.28, 0.24, 0.24, 0.09, 0.64, 0, 0, 0),
    makeCharPart(0.14, 0.18, 0.22, -0.04, 0.62, 0, 0, 0),
  ];

  const makeFaceAccentParts = (): BufferGeometry[] => [
    makeCharPart(0.30, 0.085, 0.20, 0.34, 0.62, 0, 2, 0, 0, 0, -0.05),
    makeCharPart(0.22, 0.055, 0.17, 0.30, 0.56, 0, 2, 0, 0, 0, 0.06),
    makeCharPart(0.06, 0.06, 0.045, 0.19, 0.67, 0.122, 3, 0),
    makeCharPart(0.06, 0.06, 0.045, 0.19, 0.67, -0.122, 3, 0),
  ];

  const makeHelmetParts = (
    style: HelmetStyleId,
  ): { accent: BufferGeometry[]; tinted: TintedAccentPart[] } => {
    const tinted: TintedAccentPart[] = [];
    let raw: BufferGeometry[];

    if (style === 'hardhat') {
      raw = [
        makeCharPart(0.31, 0.15, 0.29, 0.0, 0.06, 0.0, 1, 2),
        makeCharPart(0.28, 0.06, 0.08, 0.0, 0.15, 0.0, 1, 2),
        makeCharPart(0.34, 0.04, 0.32, 0.0, 0.0, 0.0, 1, 2),
        makeCharPart(0.14, 0.035, 0.26, 0.19, 0.0, 0.0, 1, 2, 0, 0, -0.08),
        makeCharPart(0.32, 0.03, 0.30, 0.0, 0.03, 0.0, 3, 0),
      ];
    } else if (style === 'bucket') {
      raw = [
        makeCharPart(0.26, 0.06, 0.26, 0.0, 0.14, 0.0, 0, 3),
        makeCharPart(0.29, 0.06, 0.29, 0.0, 0.08, 0.0, 0, 0),
        makeCharPart(0.31, 0.06, 0.31, 0.0, 0.02, 0.0, 0, 3),
        makeCharPart(0.41, 0.035, 0.41, 0.0, -0.015, 0.0, 0, 0, 0, 0, -0.05),
        makeCharPart(0.43, 0.02, 0.43, 0.0, -0.025, 0.0, 0, 3, 0, 0, -0.05),
      ];
    } else if (style === 'boss_crown') {
      // Gold-trimmed heavy riot crown helmet (0 extra DC, merged directly into player_head!)
      raw = [
        // Heavy dark-navy armored riot dome
        makeCharPart(0.33, 0.15, 0.31, 0.0, 0.065, 0.0, 0, 2),
        // Radiant golden riot lower rim & crown band
        makeCharPart(0.36, 0.048, 0.34, 0.0, 0.0, 0.0, 1, 2),
        makeCharPart(0.34, 0.045, 0.32, 0.0, 0.135, 0.0, 1, 2),
        // Three proud golden crown spires (front crest + left/right side peaks)
        makeCharPart(0.065, 0.11, 0.07, 0.13, 0.20, 0.0, 1, 2),
        makeCharPart(0.06, 0.085, 0.065, 0.0, 0.19, 0.125, 1, 2),
        makeCharPart(0.06, 0.085, 0.065, 0.0, 0.19, -0.125, 1, 2),
        makeCharPart(0.055, 0.075, 0.06, -0.12, 0.185, 0.0, 1, 2),
        // Crimson center crest gem on front golden crown spire
        makeCharPart(0.045, 0.045, 0.045, 0.155, 0.195, 0.0, 0, 3),
        // Silver polycarbonate riot face shield visor
        makeCharPart(0.11, 0.085, 0.28, 0.195, -0.035, 0.0, 1, 3, 0, 0, -0.12),
      ];
    } else if (style === 'nvg') {
      // Charcoal-black tactical fast helmet + twin glowing emerald NVG optics tubes (0 extra DC!)
      raw = [
        // Charcoal-black tactical helmet shell + side ear-cut rails
        makeCharPart(0.31, 0.145, 0.30, 0.0, 0.06, 0.0, 3, 0),
        makeCharPart(0.25, 0.06, 0.24, -0.01, 0.145, 0.0, 3, 0),
        makeCharPart(0.33, 0.04, 0.31, 0.0, 0.0, 0.0, 1, 1),
        // Forehead steel NVG flip-down mounting shroud & bridge arm
        makeCharPart(0.09, 0.07, 0.12, 0.17, 0.055, 0.0, 1, 1),
        makeCharPart(0.08, 0.035, 0.22, 0.21, 0.02, 0.0, 1, 1),
        // Twin dark tactical NVG binocular housing tubes
        makeCharPart(0.14, 0.075, 0.075, 0.24, -0.005, 0.075, 3, 0),
        makeCharPart(0.14, 0.075, 0.075, 0.24, -0.005, -0.075, 3, 0),
      ];
      // Twin vivid emerald-green glowing NVG objective lenses (pure white swatch (3,3) * bright emerald vertex color)
      const lensParts = applyTransformToParts(
        [
          makeCharPart(0.035, 0.06, 0.06, 0.315, -0.005, 0.075, 3, 3),
          makeCharPart(0.035, 0.06, 0.06, 0.315, -0.005, -0.075, 3, 3),
        ],
        0.09,
        0.75,
        0.02,
        0.244,
        0,
        0.12,
      );
      for (let i = 0; i < lensParts.length; i++) {
        tinted.push({ geo: lensParts[i]!, r: 0.16, g: 1.45, b: 0.46 });
      }
    } else {
      raw = [
        makeCharPart(0.30, 0.14, 0.29, 0.0, 0.055, 0.005, 1, 0),
        makeCharPart(0.23, 0.085, 0.22, -0.01, 0.14, 0.01, 1, 0),
        makeCharPart(0.34, 0.042, 0.32, 0.0, 0.0, 0.0, 1, 0),
        makeCharPart(0.045, 0.12, 0.23, 0.01, -0.085, -0.01, 3, 0),
      ];
    }

    return {
      accent: applyTransformToParts(raw, 0.09, 0.75, 0.02, 0.244, 0, 0.12),
      tinted,
    };
  };

  const buildHeadForHelmet = (style: HelmetStyleId): VertexColorMergedGeo => {
    const hParts = makeHelmetParts(style);
    return mergeFeatherAndAccentGeos(
      makeNeckFeatherParts(),
      [...makeFaceAccentParts(), ...hParts.accent],
      hParts.tinted,
    );
  };

  const headByHelmet: Record<HelmetStyleId, VertexColorMergedGeo> = {
    steel: buildHeadForHelmet('steel'),
    hardhat: buildHeadForHelmet('hardhat'),
    bucket: buildHeadForHelmet('bucket'),
    boss_crown: buildHeadForHelmet('boss_crown'),
    nvg: buildHeadForHelmet('nvg'),
  };
  const headMesh = new Mesh(headByHelmet.steel.geo, material);
  headMesh.name = 'player_head';
  headMesh.castShadow = false;
  headMesh.receiveShadow = true;
  headMesh.renderOrder = 1;
  neckPivot.add(headMesh);

  // --- Mesh 4 (1 Main DC, 0 Shadow DC): Merged Left & Right Orange Webbed Feet ---
  const feetGeo = mergeFeatherAndAccentGeos([], [
    makeCharPart(0.07, 0.18, 0.07, 0, 0.11, -0.15, 2, 0),
    makeCharPart(0.24, 0.05, 0.18, 0.07, 0.025, -0.15, 2, 0),
    makeCharPart(0.07, 0.18, 0.07, 0, 0.11, 0.15, 2, 0),
    makeCharPart(0.24, 0.05, 0.18, 0.07, 0.025, 0.15, 2, 0),
  ]).geo;
  const feetMesh = new Mesh(feetGeo, material);
  feetMesh.name = 'player_feet';
  feetMesh.castShadow = false;
  feetMesh.receiveShadow = true;
  feetMesh.renderOrder = 1;
  root.add(feetMesh);

  const muzzleLocal = new Vector3(0.98, 0.56, 0.31);

  let lastFeather: FeatherColorId = 'snow';
  let lastHelmet: HelmetStyleId = 'steel';
  let lastWeapon: WeaponId = 'short_rifle';
  let lastArmorTier: ArmorTier = 0;

  const rig: PlayerGooseRig = {
    root,
    bodyPivot,
    neckPivot,
    helmetPivot,
    torsoMesh,
    headMesh,
    weaponMesh,
    feetMesh,
    muzzleLocal,
    material,
    activeArmorTier: 0,
    applyAppearance(cosmetic?: CosmeticLoadout, weaponId?: WeaponId, armorTier?: ArmorTier): void {
      const nextFeather: FeatherColorId = cosmetic?.featherColor ?? 'snow';
      const nextHelmet: HelmetStyleId = cosmetic?.helmetStyle ?? 'steel';
      const nextWeapon: WeaponId = weaponId ?? 'short_rifle';
      const nextArmor: ArmorTier = armorTier ?? 0;

      if (nextFeather !== lastFeather) {
        lastFeather = nextFeather;
        tintFeatherPrefix(torsoByArmor[0], nextFeather);
        tintFeatherPrefix(torsoByArmor[1], nextFeather);
        tintFeatherPrefix(torsoByArmor[2], nextFeather);
        tintFeatherPrefix(torsoByArmor[3], nextFeather);
        tintFeatherPrefix(headByHelmet.steel, nextFeather);
        tintFeatherPrefix(headByHelmet.hardhat, nextFeather);
        tintFeatherPrefix(headByHelmet.bucket, nextFeather);
        tintFeatherPrefix(headByHelmet.boss_crown, nextFeather);
        tintFeatherPrefix(headByHelmet.nvg, nextFeather);
      }
      if (nextHelmet !== lastHelmet) {
        lastHelmet = nextHelmet;
        const nextHead = headByHelmet[nextHelmet] ?? headByHelmet.steel;
        headMesh.geometry = nextHead.geo;
      }
      if (nextWeapon !== lastWeapon) {
        lastWeapon = nextWeapon;
        weaponMesh.geometry = weaponGeos[nextWeapon];
        if (nextWeapon === 'pump_shotgun') {
          muzzleLocal.set(0.94, 0.58, 0.31);
        } else if (nextWeapon === 'smg') {
          muzzleLocal.set(0.78, 0.55, 0.31);
        } else if (nextWeapon === 'dmr') {
          muzzleLocal.set(1.22, 0.56, 0.31);
        } else {
          muzzleLocal.set(0.98, 0.56, 0.31);
        }
      }
      if (nextArmor !== lastArmorTier) {
        lastArmorTier = nextArmor;
        rig.activeArmorTier = nextArmor;
        torsoMesh.geometry = torsoByArmor[nextArmor].geo;
      }
    },
    dispose() {
      torsoByArmor[0].geo.dispose();
      torsoByArmor[1].geo.dispose();
      torsoByArmor[2].geo.dispose();
      torsoByArmor[3].geo.dispose();
      headByHelmet.steel.geo.dispose();
      headByHelmet.hardhat.geo.dispose();
      headByHelmet.bucket.geo.dispose();
      headByHelmet.boss_crown.geo.dispose();
      headByHelmet.nvg.geo.dispose();
      weaponGeos.short_rifle.dispose();
      weaponGeos.pump_shotgun.dispose();
      weaponGeos.smg.dispose();
      weaponGeos.dmr.dispose();
      feetGeo.dispose();
      material.dispose();
    },
  };

  return rig;
}

// ============================================================================
// Enemy Factions: Guard Goose vs Stray Dog (3-second unmistakable silhouettes)
// ============================================================================

export interface EnemyRig {
  root: Group;
  bodyPivot: Group;
  headPivot: Group;
  muzzleLocal: Vector3;
  material: MeshStandardMaterial;
  faction: 'guard_goose' | 'stray_dog';
  bossKind?: BossKind;
  dispose: () => void;
}

const BOSS_SCALE_BY_KIND: Record<BossKind, number> = {
  captain_goose: 1.34,
  harbor_juggernaut: 1.38,
  desert_bandit: 1.34,
  snow_sniper: 1.32,
};

export function buildEnemyRig(
  faction: 'guard_goose' | 'stray_dog',
  textures: PixelTextureBank,
  bossKind?: BossKind,
): EnemyRig {
  const root = new Group();
  root.name = bossKind ? `boss_${bossKind}` : `enemy_${faction}`;

  // Per-enemy material clone allows independent hit-flash emissive without touching other enemies
  const material = new MeshStandardMaterial({
    map: textures.charPalette,
    roughness: 0.8,
    metalness: 0.06,
  });

  const bodyPivot = new Group();
  root.add(bodyPivot);
  const headPivot = new Group();
  bodyPivot.add(headPivot);

  let bodyGeo: BufferGeometry;
  let muzzleLocal: Vector3;

  if (faction === 'guard_goose') {
    // --- Guard Goose: Tall white goose + Steel-Blue Security Vest + Navy Peaked Cap w/ Gold Badge ---
    bodyPivot.position.set(0, 0.22, 0);
    const bodyParts: BufferGeometry[] = [
      // White goose lower body & webbed feet
      makeCharPart(0.56, 0.34, 0.44, -0.02, 0.16, 0, 0, 0),
      makeCharPart(0.20, 0.06, 0.14, 0.06, -0.19, -0.14, 2, 0),
      makeCharPart(0.20, 0.06, 0.14, 0.06, -0.19, 0.14, 2, 0),
      makeCharPart(0.07, 0.18, 0.07, 0, -0.10, -0.14, 2, 0),
      makeCharPart(0.07, 0.18, 0.07, 0, -0.10, 0.14, 2, 0),
      // Steel-Blue Security Uniform Vest (high contrast vs player olive pack!)
      makeCharPart(0.54, 0.36, 0.48, 0, 0.30, 0, 3, 1),
      makeCharPart(0.16, 0.08, 0.50, 0.02, 0.47, 0, 0, 2), // navy shoulder epaulettes
      makeCharPart(0.06, 0.08, 0.08, 0.28, 0.34, -0.12, 1, 2), // gold chest badge
      // Patrol rifle on right side
      makeCharPart(0.76, 0.10, 0.09, 0.42, 0.28, 0.30, 1, 1),
      makeCharPart(0.24, 0.11, 0.09, 0.10, 0.26, 0.30, 3, 0),
    ];
    // Boss armor & signature weapon extensions merged into the exact same bodyGeo (+0 DC!)
    if (bossKind === 'captain_goose') {
      bodyParts.push(
        makeCharPart(0.58, 0.34, 0.56, 0.02, 0.31, 0, 0, 2), // reinforced captain navy cuirass
        makeCharPart(0.22, 0.10, 0.62, 0.02, 0.49, 0, 1, 2), // broad gold captain epaulettes
        makeCharPart(0.12, 0.14, 0.22, 0.30, 0.34, 0, 1, 2), // prominent gold star plaque
      );
    } else if (bossKind === 'harbor_juggernaut') {
      bodyParts.push(
        makeCharPart(0.64, 0.42, 0.62, 0.02, 0.31, 0, 1, 1), // heavy steel juggernaut chest armor
        makeCharPart(0.28, 0.14, 0.72, 0.02, 0.49, 0, 0, 2), // massive riot shoulder pauldrons
        makeCharPart(0.10, 0.12, 0.48, 0.32, 0.26, 0, 1, 2), // industrial gold hazard chest band
        makeCharPart(0.44, 0.15, 0.14, 0.64, 0.28, 0.34, 1, 1), // heavy cannon barrel shroud
      );
    } else if (bossKind === 'desert_bandit') {
      bodyParts.push(
        makeCharPart(0.58, 0.36, 0.56, 0.02, 0.30, 0, 3, 2), // weathered bandit leather vest
        makeCharPart(0.24, 0.11, 0.64, 0.02, 0.48, 0, 0, 3), // crimson raider shoulder wraps
        makeCharPart(0.10, 0.30, 0.12, 0.26, 0.32, 0.06, 1, 2, 0.4, 0, 0), // brass ammo bandolier
      );
    } else if (bossKind === 'snow_sniper') {
      bodyParts.push(
        makeCharPart(0.58, 0.36, 0.54, 0.02, 0.30, 0, 3, 3), // white winter camo parka cloak
        makeCharPart(0.22, 0.09, 0.58, 0.02, 0.48, 0, 1, 3), // frosted silver-white shoulders
        makeCharPart(0.52, 0.06, 0.06, 0.96, 0.30, 0.30, 1, 1), // long snow-sniper barrel extension
        makeCharPart(0.24, 0.08, 0.08, 0.48, 0.39, 0.30, 3, 0), // sniper scope housing
        makeCharPart(0.06, 0.06, 0.09, 0.60, 0.39, 0.30, 0, 3), // crimson laser optic lens
      );
    }

    headPivot.position.set(0.14, 0.46, 0);
    const headParts: BufferGeometry[] = [
      // Upright goose neck & head
      makeCharPart(0.17, 0.36, 0.17, 0.02, 0.18, 0, 0, 0),
      makeCharPart(0.26, 0.22, 0.24, 0.07, 0.42, 0, 0, 0),
      // Orange flat beak
      makeCharPart(0.24, 0.08, 0.16, 0.28, 0.39, 0, 2, 0),
      // Black eyes
      makeCharPart(0.05, 0.05, 0.04, 0.16, 0.45, 0.12, 3, 0),
      makeCharPart(0.05, 0.05, 0.04, 0.16, 0.45, -0.12, 3, 0),
    ];
    if (bossKind === 'captain_goose') {
      // Gold-trimmed heavy riot captain helmet + visor
      headParts.push(
        makeCharPart(0.38, 0.18, 0.36, 0.06, 0.56, 0, 0, 2),
        makeCharPart(0.40, 0.05, 0.38, 0.06, 0.50, 0, 1, 2), // gold riot rim
        makeCharPart(0.22, 0.10, 0.30, 0.24, 0.49, 0, 1, 3), // silver polycarbonate riot visor
        makeCharPart(0.10, 0.08, 0.10, 0.25, 0.61, 0, 1, 2), // gold captain crest
      );
    } else if (bossKind === 'harbor_juggernaut') {
      // Massive heavy armored steel riot dome helmet with gold stripe
      headParts.push(
        makeCharPart(0.42, 0.24, 0.40, 0.06, 0.56, 0, 1, 1),
        makeCharPart(0.44, 0.06, 0.42, 0.06, 0.48, 0, 1, 2), // gold heavy trim
        makeCharPart(0.14, 0.14, 0.36, 0.26, 0.48, 0, 3, 0), // armored face shield
        makeCharPart(0.16, 0.04, 0.26, 0.28, 0.50, 0, 1, 3), // narrow eye slit
      );
    } else if (bossKind === 'desert_bandit') {
      // Bold red bandana helmet + dark desert goggles
      headParts.push(
        makeCharPart(0.38, 0.18, 0.36, 0.06, 0.56, 0, 0, 3), // red bandana helmet
        makeCharPart(0.22, 0.10, 0.14, -0.16, 0.48, 0, 0, 3, 0, 0, 0.45), // trailing bandana tails
        makeCharPart(0.12, 0.09, 0.32, 0.22, 0.47, 0, 1, 2), // brass desert goggles frame
        makeCharPart(0.14, 0.06, 0.26, 0.24, 0.47, 0, 3, 0), // dark tinted lenses
      );
    } else if (bossKind === 'snow_sniper') {
      // White arctic sniper ushanka / hood cap + crimson tactical visor
      headParts.push(
        makeCharPart(0.38, 0.20, 0.36, 0.06, 0.56, 0, 3, 3), // bright snow-white winter cap
        makeCharPart(0.30, 0.14, 0.38, 0.02, 0.46, 0, 0, 0), // warm white earflaps
        makeCharPart(0.14, 0.06, 0.28, 0.23, 0.48, 0, 0, 3), // crimson rangefinder visor
      );
    } else {
      // Standard guard goose navy peaked security officer cap + visor + gold emblem
      headParts.push(
        makeCharPart(0.34, 0.14, 0.32, 0.06, 0.56, 0, 0, 2),
        makeCharPart(0.20, 0.04, 0.28, 0.23, 0.51, 0, 3, 0), // black visor bill
        makeCharPart(0.06, 0.07, 0.08, 0.23, 0.58, 0, 1, 2), // gold cap insignia
      );
    }
    // P1-07: Bake headParts into bodyGeo at headPivot offset => 1 Main DC per enemy/boss (saves 6 DC at 5 enemies + 1 boss!)
    for (let i = 0; i < headParts.length; i++) {
      headParts[i]!.translate(0.14, 0.46, 0);
      bodyParts.push(headParts[i]!);
    }
    bodyGeo = mergeGeometries(bodyParts);
    muzzleLocal = new Vector3(bossKind === 'snow_sniper' ? 1.24 : 0.84, 0.50, 0.30);
  } else {
    // --- Stray Dog Scavenger: Lower crouched tan/spotted canine + Bright Red Bandana + Upright Ears + SMG ---
    bodyPivot.position.set(0, 0.18, 0);
    const bodyParts: BufferGeometry[] = [
      // Elongated tan dog torso with dark brown back patch
      makeCharPart(0.72, 0.34, 0.38, -0.06, 0.24, 0, 2, 2),
      makeCharPart(0.36, 0.14, 0.40, -0.12, 0.36, 0, 3, 2), // dark brown back saddle spot
      // Four sturdy tan/brown legs
      makeCharPart(0.13, 0.26, 0.12, 0.18, -0.02, -0.14, 2, 2),
      makeCharPart(0.13, 0.26, 0.12, 0.18, -0.02, 0.14, 2, 2),
      makeCharPart(0.13, 0.26, 0.12, -0.28, -0.02, -0.14, 3, 2),
      makeCharPart(0.13, 0.26, 0.12, -0.28, -0.02, 0.14, 2, 2),
      // Perky angled tail
      makeCharPart(0.24, 0.10, 0.10, -0.48, 0.38, 0, 3, 2, 0, 0, 0.65),
      // Unmistakable Bright Red Neck Bandana Scarf!
      makeCharPart(0.26, 0.16, 0.44, 0.22, 0.30, 0, 0, 3),
      makeCharPart(0.14, 0.18, 0.20, 0.32, 0.18, 0, 0, 3, 0, 0, -0.28),
      // Compact side-mounted scrap SMG
      makeCharPart(0.54, 0.11, 0.09, 0.34, 0.26, 0.26, 1, 1),
      makeCharPart(0.08, 0.18, 0.07, 0.36, 0.14, 0.26, 3, 0),
    ];
    if (bossKind) {
      // Heavy spiked leather/gold boss harness for canine bosses (e.g., desert_bandit)
      bodyParts.push(
        makeCharPart(0.52, 0.24, 0.48, -0.02, 0.30, 0, 0, 3),
        makeCharPart(0.18, 0.12, 0.54, 0.08, 0.42, 0, 1, 2),
      );
    }

    headPivot.position.set(0.28, 0.40, 0);
    const headParts: BufferGeometry[] = [
      // Canine head & prominent muzzle snout
      makeCharPart(0.30, 0.26, 0.28, 0.08, 0.10, 0, 2, 2),
      makeCharPart(0.20, 0.14, 0.16, 0.28, 0.04, 0, 2, 2),
      makeCharPart(0.07, 0.06, 0.09, 0.37, 0.08, 0, 3, 0), // black dog nose
      // Dark eye patch + sharp black eyes
      makeCharPart(0.12, 0.12, 0.04, 0.14, 0.13, 0.14, 3, 2),
      makeCharPart(0.06, 0.06, 0.05, 0.16, 0.13, 0.145, 3, 0),
      makeCharPart(0.06, 0.06, 0.05, 0.16, 0.13, -0.145, 3, 0),
      // Two tall alert pointed dog ears (iconic silhouette!)
      makeCharPart(0.10, 0.20, 0.09, 0.02, 0.30, -0.10, 3, 2, -0.15, 0, -0.1),
      makeCharPart(0.10, 0.20, 0.09, 0.02, 0.30, 0.10, 2, 2, 0.15, 0, -0.1),
    ];
    if (bossKind === 'desert_bandit') {
      // Crimson bandit helmet + brass goggles for canine boss
      headParts.push(
        makeCharPart(0.36, 0.14, 0.34, 0.06, 0.24, 0, 0, 3),
        makeCharPart(0.14, 0.08, 0.30, 0.22, 0.18, 0, 1, 2),
      );
    } else if (bossKind === 'snow_sniper') {
      headParts.push(
        makeCharPart(0.36, 0.16, 0.34, 0.06, 0.24, 0, 3, 3),
        makeCharPart(0.14, 0.06, 0.28, 0.22, 0.17, 0, 0, 3),
      );
    } else if (bossKind) {
      headParts.push(
        makeCharPart(0.36, 0.16, 0.34, 0.06, 0.24, 0, 1, 1),
        makeCharPart(0.38, 0.05, 0.36, 0.06, 0.18, 0, 1, 2),
      );
    }
    // P1-07: Bake headParts into bodyGeo at headPivot offset => 1 Main DC per enemy/boss!
    for (let i = 0; i < headParts.length; i++) {
      headParts[i]!.translate(0.28, 0.40, 0);
      bodyParts.push(headParts[i]!);
    }
    bodyGeo = mergeGeometries(bodyParts);
    muzzleLocal = new Vector3(0.64, 0.44, 0.26);
  }

  // Boss scale multiplier (1.32~1.38x) for immediate top-down visual authority!
  if (bossKind) {
    const bossScale = BOSS_SCALE_BY_KIND[bossKind] ?? 1.35;
    root.scale.set(bossScale, bossScale, bossScale);
  }

  // Single merged 1-DC mesh per enemy/boss (0 Shadow DC; relies on crisp pooled dynShadowInst!)
  const bodyMesh = new Mesh(bodyGeo, material);
  bodyMesh.castShadow = false;
  bodyMesh.receiveShadow = true;
  bodyMesh.renderOrder = 1;
  bodyPivot.add(bodyMesh);

  return {
    root,
    bodyPivot,
    headPivot,
    muzzleLocal,
    material,
    faction,
    bossKind,
    dispose() {
      bodyGeo.dispose();
      material.dispose();
    },
  };
}

// ============================================================================
// Compact 3-Station Miniature Hideout Yard Props (V9: Zero Sky Beams!)
// ============================================================================

export interface HideoutStationRigItem {
  id: string;
  kind: HideoutStationKind;
  x: number;
  z: number;
  /** Animated pivot: stash lid (18 deg) or deploy gate leaf (22 deg) */
  animPivot: Group | null;
  /** Emissive indicator material: workbench desk lamp or deploy gate emerald signal */
  glowMat: MeshStandardMaterial | null;
  /** Smooth 0..1 proximity blend (within 2.3m) */
  proximity: number;
}

export interface HideoutStationRigs {
  group: Group;
  items: HideoutStationRigItem[];
  dispose: () => void;
}

export function buildHideoutStations(
  stations: readonly HideoutStationDef[],
  textures: PixelTextureBank,
  playerPosUniform?: { value: Vector3 },
  camPosUniform?: { value: Vector3 },
): HideoutStationRigs {
  const group = new Group();
  group.name = 'hideout_stations';

  const staticParts: BufferGeometry[] = [];
  const canopyParts: BufferGeometry[] = [];
  const items: HideoutStationRigItem[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const sharedMat = new MeshStandardMaterial({
    map: textures.charPalette,
    roughness: 0.78,
    metalness: 0.14,
  });
  disposables.push(sharedMat);

  for (let i = 0; i < stations.length; i++) {
    const st = stations[i]!;
    const sx = st.x;
    const sz = st.z;

    if (st.kind === 'stash') {
      // --- 仓库箱 (T-P0-3 / T-P1-3): Visual center shifted NW (-4.4, -1.1) from clear interact point (-3.2, 0.3) ---
      const vx = sx - 1.2;
      const vz = sz - 1.4;

      // Distinctive military olive-green + wood-framed storage locker (unmistakable vs plain orange field cartons!)
      staticParts.push(makeCharPart(1.88, 0.74, 1.02, vx, 0.37, vz, 0, 1)); // olive-green armored locker hull
      // Bold yellow stencil stripe across front & reinforced timber corner rails
      staticParts.push(makeCharPart(1.62, 0.12, 0.06, vx, 0.44, vz + 0.52, 1, 2));
      staticParts.push(makeCharPart(0.14, 0.78, 0.14, vx - 0.90, 0.39, vz - 0.46, 2, 1));
      staticParts.push(makeCharPart(0.14, 0.78, 0.14, vx + 0.90, 0.39, vz - 0.46, 2, 1));
      staticParts.push(makeCharPart(0.14, 0.78, 0.14, vx - 0.90, 0.39, vz + 0.46, 2, 1));
      staticParts.push(makeCharPart(0.14, 0.78, 0.14, vx + 0.90, 0.39, vz + 0.46, 2, 1));
      // Stacked military steel supply crate on right end
      staticParts.push(makeCharPart(0.76, 0.52, 0.62, vx + 0.56, 1.00, vz - 0.08, 1, 0));
      staticParts.push(makeCharPart(0.14, 0.16, 0.08, vx + 0.56, 1.00, vz + 0.24, 1, 3)); // silver clasp
      // Heavy front silver padlock
      staticParts.push(makeCharPart(0.20, 0.24, 0.08, vx - 0.28, 0.58, vz + 0.53, 1, 3));
      staticParts.push(makeCharPart(0.10, 0.10, 0.06, vx - 0.28, 0.73, vz + 0.52, 1, 1));

      // Green awning posts & pitched canopy eaves -> separate peek-dithered canopy mesh (100% clear goose when near!)
      canopyParts.push(makeCharPart(0.10, 2.08, 0.10, vx - 1.04, 1.04, vz - 0.56, 1, 1));
      canopyParts.push(makeCharPart(0.10, 2.08, 0.10, vx + 1.04, 1.04, vz - 0.56, 1, 1));
      canopyParts.push(makeCharPart(2.28, 0.10, 1.36, vx, 2.06, vz - 0.06, 0, 1, 0.18, 0, 0));

      // Articulated hinged upper lid on left main chest (lifts smoothly 18 deg when player approaches (-3.2, 0.3))
      const lidPivot = new Group();
      lidPivot.position.set(vx - 0.32, 0.74, vz - 0.50);
      const lidGeo = mergeGeometries([
        makeCharPart(1.16, 0.12, 1.06, 0, 0.06, 0.53, 1, 0),
        makeCharPart(1.18, 0.05, 0.12, 0, 0.12, 1.00, 1, 3), // bright steel lip
      ]);
      const lidMesh = new Mesh(lidGeo, sharedMat);
      lidMesh.castShadow = false;
      lidMesh.receiveShadow = true;
      lidMesh.renderOrder = 1;
      lidPivot.add(lidMesh);
      group.add(lidPivot);
      disposables.push(lidGeo);

      items.push({
        id: st.id,
        kind: st.kind,
        x: sx,
        z: sz,
        animPivot: lidPivot,
        glowMat: null,
        proximity: 0,
      });
    } else if (st.kind === 'workbench') {
      // --- 工作台: Timber gunsmith bench + rifle parts + red-white toolbox + warm pixel lamp + pegboard ---
      staticParts.push(makeCharPart(2.05, 0.12, 1.02, sx, 0.86, sz, 2, 3));
      staticParts.push(makeCharPart(0.12, 0.84, 0.12, sx - 0.9, 0.42, sz - 0.4, 2, 1));
      staticParts.push(makeCharPart(0.12, 0.84, 0.12, sx + 0.9, 0.42, sz - 0.4, 2, 1));
      staticParts.push(makeCharPart(0.12, 0.84, 0.12, sx - 0.9, 0.42, sz + 0.4, 2, 1));
      staticParts.push(makeCharPart(0.12, 0.84, 0.12, sx + 0.9, 0.42, sz + 0.4, 2, 1));
      staticParts.push(makeCharPart(1.8, 0.08, 0.82, sx, 0.24, sz, 2, 1));
      // Rifle / shotgun gunsmith parts laid out on tabletop
      staticParts.push(makeCharPart(0.46, 0.09, 0.10, sx - 0.12, 0.96, sz + 0.12, 1, 1, 0, 0.18, 0));
      staticParts.push(makeCharPart(0.32, 0.08, 0.09, sx - 0.48, 0.95, sz + 0.18, 2, 1, 0, 0.18, 0));
      staticParts.push(makeCharPart(0.42, 0.05, 0.05, sx + 0.24, 0.96, sz + 0.04, 1, 1, 0, 0.18, 0));
      // Compact red & white metal toolbox on right edge
      staticParts.push(makeCharPart(0.56, 0.28, 0.34, sx + 0.64, 1.06, sz + 0.16, 0, 3));
      staticParts.push(makeCharPart(0.58, 0.07, 0.36, sx + 0.64, 1.06, sz + 0.16, 0, 0)); // white stripe
      staticParts.push(makeCharPart(0.24, 0.05, 0.05, sx + 0.64, 1.24, sz + 0.16, 1, 3)); // silver handle
      // Rear tool pegboard & mounted wrench/parts silhouettes
      staticParts.push(makeCharPart(1.92, 0.95, 0.08, sx, 1.42, sz - 0.48, 2, 1));
      staticParts.push(makeCharPart(0.10, 0.42, 0.06, sx - 0.56, 1.46, sz - 0.42, 1, 3, 0, 0, 0.15));
      staticParts.push(makeCharPart(0.10, 0.36, 0.06, sx - 0.26, 1.44, sz - 0.42, 1, 1, 0, 0, -0.1));
      staticParts.push(makeCharPart(0.34, 0.12, 0.06, sx + 0.28, 1.54, sz - 0.42, 1, 3));
      // Articulated desk lamp arm & dark metal shade
      staticParts.push(makeCharPart(0.14, 0.06, 0.14, sx - 0.72, 0.95, sz - 0.24, 1, 1));
      staticParts.push(makeCharPart(0.06, 0.46, 0.06, sx - 0.72, 1.18, sz - 0.22, 1, 1, 0.16, 0, -0.18));
      staticParts.push(makeCharPart(0.26, 0.16, 0.22, sx - 0.58, 1.42, sz - 0.10, 1, 0, 0.35, 0, -0.35));

      // Warm amber pixel lamp bulb/glow (breathes warmly when player approaches < 2.3m)
      const lampGeo = makeTransformedBox(0.22, 0.15, 0.19, sx - 0.55, 1.35, sz - 0.05, 0.35, 0, -0.35);
      const lampMat = new MeshStandardMaterial({
        color: new Color(0xffe5a8),
        emissive: new Color(0xffab3d),
        emissiveIntensity: 0.92,
        roughness: 0.32,
        metalness: 0.0,
      });
      const lampMesh = new Mesh(lampGeo, lampMat);
      lampMesh.castShadow = false;
      lampMesh.receiveShadow = false;
      lampMesh.renderOrder = 2;
      group.add(lampMesh);
      disposables.push(lampGeo, lampMat);

      items.push({
        id: st.id,
        kind: st.kind,
        x: sx,
        z: sz,
        animPivot: null,
        glowMat: lampMat,
        proximity: 0,
      });
    } else if (st.kind === 'mirror') {
      // --- 旧木小镜子 (T-P1-4): Rustic old-wood pixel mirror + pale blue diagonal glint + small wooden stool ---
      // Positioned cleanly against SE brick wall (st.x + 1.05, st.z + 0.15), angled slightly toward interact spot!
      const mx = sx + 1.05;
      const mz = sz + 0.15;
      const mYaw = -0.35; // Gently faces NW toward courtyard center & goose standing at (sx, sz)
      const cosM = Math.cos(mYaw);
      const sinM = Math.sin(mYaw);
      const toWorld = (lx: number, lz: number): [number, number] => [
        mx + lx * cosM + lz * sinM,
        mz - lx * sinM + lz * cosM,
      ];

      // Rustic weathered dark-wood upright frame (left/right stiles, top/bottom rails, rear kickstand & feet)
      const frameParts: ReadonlyArray<readonly [number, number, number, number, number, number, number, number, number]> = [
        // [w, h, d, lx, ly, lz, col, row, tiltX]
        [0.10, 1.36, 0.10, -0.36, 0.86, 0.0, 2, 1, -0.14], // left stile
        [0.10, 1.36, 0.10, 0.36, 0.86, 0.0, 2, 1, -0.14], // right stile
        [0.84, 0.12, 0.12, 0.0, 1.50, -0.09, 2, 3, -0.14], // top rustic crown rail
        [0.84, 0.10, 0.12, 0.0, 0.22, 0.08, 2, 3, -0.14], // bottom sill rail
        [0.64, 1.20, 0.05, 0.0, 0.86, -0.04, 2, 1, -0.14], // wood backing board
        [0.08, 1.05, 0.08, -0.28, 0.52, -0.32, 2, 1, 0.34], // rear left kickstand leg
        [0.08, 1.05, 0.08, 0.28, 0.52, -0.32, 2, 1, 0.34], // rear right kickstand leg
        [0.10, 0.10, 0.52, -0.34, 0.05, -0.10, 2, 1, 0], // left floor skid
        [0.10, 0.10, 0.52, 0.34, 0.05, -0.10, 2, 1, 0], // right floor skid
      ];
      for (let f = 0; f < frameParts.length; f++) {
        const [fw, fh, fd, lx, ly, lz, col, row, tiltX] = frameParts[f]!;
        const [wx, wz] = toWorld(lx, lz);
        staticParts.push(makeCharPart(fw, fh, fd, wx, ly, wz, col, row, tiltX, mYaw, 0));
      }

      // Cozy small round/square wooden stool resting beside the mirror (low & non-blocking)
      const [stoolX, stoolZ] = toWorld(-0.78, 0.38);
      staticParts.push(makeCharPart(0.46, 0.08, 0.46, stoolX, 0.38, stoolZ, 2, 3, 0, 0.22, 0));
      staticParts.push(makeCharPart(0.08, 0.36, 0.08, stoolX - 0.15, 0.18, stoolZ - 0.15, 2, 1));
      staticParts.push(makeCharPart(0.08, 0.36, 0.08, stoolX + 0.15, 0.18, stoolZ - 0.15, 2, 1));
      staticParts.push(makeCharPart(0.08, 0.36, 0.08, stoolX - 0.15, 0.18, stoolZ + 0.15, 2, 1));
      staticParts.push(makeCharPart(0.08, 0.36, 0.08, stoolX + 0.15, 0.18, stoolZ + 0.15, 2, 1));

      // Pale sky-blue diagonal-glint pixel mirror glass pane (shimmers gently when goose walks near!)
      const [gx, gz] = toWorld(0.0, 0.02);
      const glassGeo = makeTransformedBox(0.62, 1.16, 0.03, gx, 0.86, gz, -0.14, mYaw, 0);
      const mirrorMat = new MeshStandardMaterial({
        map: textures.mirrorGlass,
        emissive: new Color(0x88cbe6),
        emissiveIntensity: 0.18,
        roughness: 0.18,
        metalness: 0.25,
      });
      const glassMesh = new Mesh(glassGeo, mirrorMat);
      glassMesh.name = 'hideout_old_mirror_glass';
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = true;
      glassMesh.renderOrder = 2;
      group.add(glassMesh);
      disposables.push(glassGeo, mirrorMat);

      items.push({
        id: st.id,
        kind: st.kind,
        x: sx,
        z: sz,
        animPivot: null,
        glowMat: mirrorMat,
        proximity: 0,
      });
    } else if (st.kind === 'merchant') {
      // --- 5th Hideout Station: Black-Market Merchant Goose Stall (SW corner awning + sunglasses merchant goose!) ---
      const vx = sx - 0.85;
      const vz = sz + 0.72;
      // Rustic timber + steel market stall counter & side shelves (merged into staticParts => 0 extra DC!)
      staticParts.push(makeCharPart(2.05, 0.86, 0.84, vx, 0.43, vz, 2, 3, 0, 0.22, 0));
      staticParts.push(makeCharPart(2.14, 0.10, 0.94, vx, 0.88, vz, 2, 1, 0, 0.22, 0));
      // Gold-trimmed black-market display wares (ammo box, medkit & brass lockbox on counter!)
      staticParts.push(makeCharPart(0.42, 0.22, 0.28, vx - 0.56, 1.04, vz - 0.08, 1, 2, 0, 0.35, 0));
      staticParts.push(makeCharPart(0.36, 0.20, 0.26, vx + 0.54, 1.03, vz + 0.06, 0, 3, 0, 0.08, 0));
      staticParts.push(makeCharPart(0.18, 0.06, 0.18, vx + 0.54, 1.14, vz + 0.06, 0, 0, 0, 0.08, 0)); // white med cross
      staticParts.push(makeCharPart(0.34, 0.16, 0.24, vx + 0.04, 1.00, vz - 0.16, 1, 1, 0, -0.15, 0));

      // R-P2: Raised (+0.46m) & slightly set-back (-0.30m Z) striped red & dark-navy black-market awning
      // so the sunglasses-wearing Merchant Goose NPC's face & shades stay 100% clearly visible from default hideout camera!
      canopyParts.push(makeCharPart(0.10, 2.54, 0.10, vx - 1.00, 1.27, vz + 0.22, 1, 1));
      canopyParts.push(makeCharPart(0.10, 2.54, 0.10, vx + 1.00, 1.27, vz + 0.22, 1, 1));
      canopyParts.push(makeCharPart(2.36, 0.10, 1.42, vx, 2.52, vz - 0.30, 0, 3, -0.16, 0.22, 0)); // crimson awning
      canopyParts.push(makeCharPart(0.54, 0.12, 1.44, vx - 0.62, 2.53, vz - 0.30, 0, 2, -0.16, 0.22, 0)); // dark stripe
      canopyParts.push(makeCharPart(0.54, 0.12, 1.44, vx + 0.62, 2.53, vz - 0.30, 0, 2, -0.16, 0.22, 0)); // dark stripe

      // Cool Black-Market Merchant Goose NPC standing behind counter wearing glossy black sunglasses!
      const npcPivot = new Group();
      npcPivot.name = 'hideout_merchant_goose';
      npcPivot.position.set(vx - 0.12, 0.22, vz + 0.56);
      npcPivot.rotation.y = 0.72; // Faces NE toward courtyard & approaching player
      const npcGeo = mergeGeometries([
        // Plump white goose body + sleek dark-navy black-market trench vest
        makeCharPart(0.58, 0.40, 0.46, 0, 0.24, 0, 0, 0),
        makeCharPart(0.54, 0.34, 0.50, 0.02, 0.28, 0, 0, 2), // dark trench vest
        makeCharPart(0.10, 0.16, 0.10, 0.26, 0.34, 0, 1, 2), // flashy gold chain pendant
        // Orange webbed feet
        makeCharPart(0.20, 0.06, 0.14, 0.04, -0.18, -0.14, 2, 0),
        makeCharPart(0.20, 0.06, 0.14, 0.04, -0.18, 0.14, 2, 0),
        // Upright slender white goose neck + head + orange beak
        makeCharPart(0.16, 0.40, 0.16, 0.10, 0.62, 0, 0, 0),
        makeCharPart(0.26, 0.22, 0.24, 0.14, 0.88, 0, 0, 0),
        makeCharPart(0.26, 0.08, 0.18, 0.36, 0.85, 0, 2, 0),
        // Iconic cool glossy black wraparound sunglasses + silver specular glints!
        makeCharPart(0.12, 0.09, 0.30, 0.25, 0.91, 0, 3, 0),
        makeCharPart(0.04, 0.04, 0.06, 0.31, 0.93, 0.08, 1, 3),
        makeCharPart(0.04, 0.04, 0.06, 0.31, 0.93, -0.08, 1, 3),
        // Stylish dark beret cap with gold band
        makeCharPart(0.34, 0.11, 0.32, 0.12, 1.03, 0, 3, 0, 0.16, 0, -0.08),
        makeCharPart(0.32, 0.04, 0.30, 0.12, 0.98, 0, 1, 2, 0.16, 0, -0.08),
      ]);
      const npcMesh = new Mesh(npcGeo, sharedMat);
      npcMesh.castShadow = false;
      npcMesh.receiveShadow = true;
      npcMesh.renderOrder = 1;
      npcPivot.add(npcMesh);
      group.add(npcPivot);
      disposables.push(npcGeo);

      // Warm hanging stall lantern bulb (elevated cleanly beneath raised awning)
      const lanternGeo = makeTransformedBox(0.20, 0.22, 0.20, vx + 0.82, 2.12, vz - 0.38);
      const lanternMat = new MeshStandardMaterial({
        color: new Color(0xffe08a),
        emissive: new Color(0xff9e2c),
        emissiveIntensity: 0.9,
        roughness: 0.3,
        metalness: 0.0,
      });
      const lanternMesh = new Mesh(lanternGeo, lanternMat);
      lanternMesh.castShadow = false;
      lanternMesh.receiveShadow = false;
      lanternMesh.renderOrder = 2;
      group.add(lanternMesh);
      disposables.push(lanternGeo, lanternMat);

      items.push({
        id: st.id,
        kind: st.kind,
        x: sx,
        z: sz,
        animPivot: npcPivot,
        glowMat: lanternMat,
        proximity: 0,
      });
    } else {
      // --- 出发铁门: Double industrial steel gate seated cleanly inside north brick opening ---
      const gz = sz < -3.5 ? sz - 0.92 : sz;
      // Heavy steel gate posts & overhead lintel beam
      staticParts.push(makeCharPart(0.24, 2.45, 0.28, sx - 1.38, 1.22, gz, 1, 1));
      staticParts.push(makeCharPart(0.24, 2.45, 0.28, sx + 1.38, 1.22, gz, 1, 1));
      staticParts.push(makeCharPart(3.08, 0.28, 0.36, sx, 2.46, gz, 1, 1));
      // Fixed left industrial gate leaf
      staticParts.push(makeCharPart(1.24, 2.15, 0.14, sx - 0.64, 1.12, gz, 1, 1));
      staticParts.push(makeCharPart(1.06, 0.65, 0.18, sx - 0.64, 1.56, gz, 3, 0)); // recessed dark panel
      // Yellow-black hazard threshold strip at gate base
      for (let h = 0; h < 6; h++) {
        const hx = sx - 1.1 + h * 0.44;
        staticParts.push(makeCharPart(0.24, 0.10, 0.36, hx, 0.05, gz, h % 2 === 0 ? 1 : 3, h % 2 === 0 ? 2 : 0));
      }
      // Overhead signal lamp housing
      staticParts.push(makeCharPart(0.44, 0.20, 0.26, sx, 2.66, gz + 0.08, 3, 0));

      // Right gate leaf hinged at right post (+1.26) — smoothly pushes open 22 deg when player approaches < 2.3m
      const gatePivot = new Group();
      gatePivot.position.set(sx + 1.26, 0, gz);
      const leafGeo = mergeGeometries([
        makeCharPart(1.24, 2.15, 0.14, -0.62, 1.12, 0, 1, 1),
        makeCharPart(1.06, 0.65, 0.18, -0.62, 1.56, 0, 3, 0),
        makeCharPart(0.18, 0.10, 0.20, -1.04, 1.06, 0.04, 1, 3), // silver push handle
        makeCharPart(1.18, 0.18, 0.17, -0.62, 0.32, 0, 1, 2), // hazard yellow stripe
      ]);
      const leafMesh = new Mesh(leafGeo, sharedMat);
      leafMesh.castShadow = false;
      leafMesh.receiveShadow = true;
      leafMesh.renderOrder = 1;
      gatePivot.add(leafMesh);
      group.add(gatePivot);
      disposables.push(leafGeo);

      // Emerald pixel beacon light on gate header (gentle breath, zero sky pillar)
      const sigGeo = makeTransformedBox(0.32, 0.14, 0.20, sx, 2.66, gz + 0.16);
      const sigMat = new MeshStandardMaterial({
        color: new Color(0x63f0a0),
        emissive: new Color(0x2cd879),
        emissiveIntensity: 0.95,
        roughness: 0.28,
        metalness: 0.0,
      });
      const sigMesh = new Mesh(sigGeo, sigMat);
      sigMesh.castShadow = false;
      sigMesh.receiveShadow = false;
      sigMesh.renderOrder = 2;
      group.add(sigMesh);
      disposables.push(sigGeo, sigMat);

      items.push({
        id: st.id,
        kind: st.kind,
        x: sx,
        z: sz,
        animPivot: gatePivot,
        glowMat: sigMat,
        proximity: 0,
      });
    }
  }

  // --- Cozy Non-Blocking Corner Narrative Props (0 extra DC: merged into staticParts! T-P1-3) ---
  // 1. SW corner wooden pallet + stacked supply crates (omit if 5th merchant stall occupies SW corner)
  const hasSwMerchant = stations.some((s) => s.kind === 'merchant' && s.x < -1 && s.z > 1);
  if (!hasSwMerchant) {
    staticParts.push(makeCharPart(1.22, 0.10, 0.84, -6.1, 0.05, 3.9, 2, 3, 0, 0.12, 0));
    staticParts.push(makeCharPart(1.16, 0.08, 0.14, -6.1, 0.13, 3.62, 2, 1, 0, 0.12, 0));
    staticParts.push(makeCharPart(1.16, 0.08, 0.14, -6.1, 0.13, 4.18, 2, 1, 0, 0.12, 0));
    staticParts.push(makeCharPart(0.56, 0.44, 0.52, -6.28, 0.36, 3.95, 2, 3, 0, -0.08, 0));
    staticParts.push(makeCharPart(0.42, 0.36, 0.42, -5.78, 0.32, 3.78, 2, 1, 0, 0.24, 0));
  }

  // 2. NW corner weathered oil drums (2 cylindrical barrels tucked by north-west corner)
  const drumA = new CylinderGeometry(0.30, 0.30, 0.86, 8);
  drumA.translate(-6.22, 0.43, -4.18);
  mapCharSwatch(drumA, 3, 1); // steel-blue industrial drum
  staticParts.push(drumA);
  const drumB = new CylinderGeometry(0.28, 0.28, 0.78, 8);
  drumB.translate(-5.65, 0.39, -4.30);
  mapCharSwatch(drumB, 0, 1); // olive utility drum
  staticParts.push(drumB);

  // 3. SE corner low stacked sandbags + small wooden crate (keeps all 4 stations & 5-step lanes wide open)
  staticParts.push(makeCharPart(0.88, 0.28, 0.44, 6.08, 0.14, 4.18, 2, 2, 0, -0.25, 0));
  staticParts.push(makeCharPart(0.76, 0.26, 0.40, 6.18, 0.40, 4.20, 2, 2, 0, -0.18, 0));
  staticParts.push(makeCharPart(0.48, 0.38, 0.44, 6.26, 0.19, 3.65, 2, 3, 0, 0.15, 0));

  if (staticParts.length > 0) {
    const mergedStatic = mergeGeometries(staticParts);
    const staticMesh = new Mesh(mergedStatic, sharedMat);
    staticMesh.name = 'hideout_stations_static';
    staticMesh.castShadow = true;
    staticMesh.receiveShadow = true;
    staticMesh.renderOrder = 1;
    group.add(staticMesh);
    disposables.push(mergedStatic);
  }

  // Stash green canopy uses the EXACT same foreground capsule-ray Bayer dither so walking near NEVER hides the goose!
  if (canopyParts.length > 0) {
    const canopyMat = attachPlayerPeekDither(
      new MeshStandardMaterial({
        map: textures.charPalette,
        roughness: 0.86,
        metalness: 0.06,
      }),
      playerPosUniform,
      camPosUniform,
    );
    const mergedCanopy = mergeGeometries(canopyParts);
    const canopyMesh = new Mesh(mergedCanopy, canopyMat);
    canopyMesh.name = 'hideout_stash_canopy';
    canopyMesh.castShadow = false;
    canopyMesh.receiveShadow = true;
    canopyMesh.renderOrder = 1;
    group.add(canopyMesh);
    disposables.push(mergedCanopy, canopyMat);
  }

  return {
    group,
    items,
    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i]!.dispose();
      }
    },
  };
}

// ============================================================================
// Pooled Dynamic Tactical Prop Geometries (Explosive Barrels & Grenades)
// Mapped onto shared `charPalette` => 0 extra textures!
// ============================================================================

/**
 * High-contrast explosive crimson oil drum with crisp white warning center stripe & dark hoops.
 */
export function buildExplosiveBarrelGeometry(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  // Lower red drum section
  const bot = new CylinderGeometry(0.40, 0.40, 0.40, 10);
  bot.translate(0, 0.20, 0);
  mapCharSwatch(bot, 0, 3); // bright crimson red
  parts.push(bot);
  // Crisp white hazard warning center band
  const mid = new CylinderGeometry(0.41, 0.41, 0.22, 10);
  mid.translate(0, 0.51, 0);
  mapCharSwatch(mid, 3, 3); // crisp white
  parts.push(mid);
  // Upper red drum section
  const top = new CylinderGeometry(0.40, 0.40, 0.40, 10);
  top.translate(0, 0.82, 0);
  mapCharSwatch(top, 0, 3); // bright crimson red
  parts.push(top);
  // Twin dark steel rolling hoops + top bung cap
  const hoopA = new CylinderGeometry(0.43, 0.43, 0.055, 10);
  hoopA.translate(0, 0.36, 0);
  mapCharSwatch(hoopA, 1, 1);
  parts.push(hoopA);
  const hoopB = new CylinderGeometry(0.43, 0.43, 0.055, 10);
  hoopB.translate(0, 0.68, 0);
  mapCharSwatch(hoopB, 1, 1);
  parts.push(hoopB);
  const cap = new CylinderGeometry(0.08, 0.08, 0.06, 6);
  cap.translate(0.16, 1.04, 0.08);
  mapCharSwatch(cap, 1, 3); // silver bung cap
  parts.push(cap);
  return mergeGeometries(parts);
}

/**
 * Compact dark-olive tactical fragmentation grenade with brass spoon & fuse head.
 */
export function buildGrenadeGeometry(): BufferGeometry {
  return mergeGeometries([
    makeCharPart(0.22, 0.28, 0.22, 0, 0, 0, 1, 0), // olive grenade body
    makeCharPart(0.25, 0.14, 0.25, 0, 0, 0, 0, 1), // ribbed midsection
    makeCharPart(0.10, 0.10, 0.10, 0, 0.18, 0, 1, 1), // dark steel fuse top
    makeCharPart(0.06, 0.18, 0.06, 0.12, 0.12, 0, 1, 2, 0, 0, -0.22), // brass safety spoon
  ]);
}

// ============================================================================
// Companion Safebox Gosling (`pet_gosling`) — Single Batched Mesh (+1 DC, 0 Shadow DC)
// Reuses shared vertexColors:true material (0 extra materials!), 0.56x plump white gosling
// carrying a steel-gray & gold-clasp mini safebox on its back!
// ============================================================================

export interface CompanionGoslingRig {
  mesh: Mesh;
  /** Subtle warm-gold breathing highlight on the mini safebox iron box when carrying gold loot (+0 DC!) */
  setGoldGlow: (glow01: number) => void;
  dispose: () => void;
}

interface ColoredVoxelSpec {
  w: number;
  h: number;
  d: number;
  x: number;
  y: number;
  z: number;
  hex: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Highlight intensity weight when safebox holds gold loot (0 = untouched body, >0 = mini safebox / gold clasp) */
  goldGlowWeight?: number;
}

export function buildCompanionGoslingMesh(
  sharedMaterial: MeshStandardMaterial,
): CompanionGoslingRig {
  const parts: ColoredVoxelSpec[] = [
    // --- 0.56x Plump White Gosling Body (local forward = +X, feet grounded at y = 0) ---
    { w: 0.36, h: 0.26, d: 0.29, x: -0.01, y: 0.23, z: 0.0, hex: 0xfbf7ee }, // main round torso
    { w: 0.28, h: 0.29, d: 0.25, x: 0.01, y: 0.23, z: 0.0, hex: 0xfefbf3 }, // plump belly/chest fullness
    { w: 0.22, h: 0.15, d: 0.055, x: -0.03, y: 0.24, z: -0.16, hex: 0xefe9da, ry: 0.12, rz: -0.08 }, // left baby wing
    { w: 0.22, h: 0.15, d: 0.055, x: -0.03, y: 0.24, z: 0.16, hex: 0xefe9da, ry: -0.12, rz: -0.08 }, // right baby wing
    { w: 0.12, h: 0.09, d: 0.14, x: -0.20, y: 0.30, z: 0.0, hex: 0xf4efe2, rz: 0.38 }, // perky tail puff

    // --- Short Cute Neck & Round Head + Tiny Tuft ---
    { w: 0.12, h: 0.16, d: 0.12, x: 0.10, y: 0.40, z: 0.0, hex: 0xfbf7ee, rz: -0.14 },
    { w: 0.22, h: 0.20, d: 0.21, x: 0.14, y: 0.54, z: 0.0, hex: 0xfffcf5 }, // round baby head
    { w: 0.06, h: 0.05, d: 0.05, x: 0.12, y: 0.66, z: 0.0, hex: 0xfffdf8, rz: 0.22 }, // tiny crown fluff

    // --- Black Bead Eyes ---
    { w: 0.045, h: 0.045, d: 0.035, x: 0.21, y: 0.565, z: 0.10, hex: 0x19171e },
    { w: 0.045, h: 0.045, d: 0.035, x: 0.21, y: 0.565, z: -0.10, hex: 0x19171e },

    // --- Bright Orange Baby Beak ---
    { w: 0.14, h: 0.048, d: 0.12, x: 0.285, y: 0.525, z: 0.0, hex: 0xf48636, rz: -0.04 },
    { w: 0.095, h: 0.032, d: 0.095, x: 0.265, y: 0.492, z: 0.0, hex: 0xd96e26, rz: 0.06 },

    // --- Little Orange Webbed Feet (grounded cleanly at y = 0) ---
    { w: 0.044, h: 0.10, d: 0.044, x: 0.0, y: 0.065, z: -0.088, hex: 0xe6792c },
    { w: 0.135, h: 0.032, d: 0.095, x: 0.035, y: 0.016, z: -0.088, hex: 0xf48636 },
    { w: 0.044, h: 0.10, d: 0.044, x: 0.0, y: 0.065, z: 0.088, hex: 0xe6792c },
    { w: 0.135, h: 0.032, d: 0.095, x: 0.035, y: 0.016, z: 0.088, hex: 0xf48636 },

    // --- Mini Steel-Gray & Gold-Clasp Safebox Iron Case Strapped on Back! ---
    { w: 0.055, h: 0.25, d: 0.305, x: 0.04, y: 0.26, z: 0.0, hex: 0x4b3f35 }, // leather harness strap
    { w: 0.22, h: 0.21, d: 0.25, x: -0.09, y: 0.42, z: 0.0, hex: 0x3b4450, rz: 0.14, goldGlowWeight: 0.45 }, // deep steel-gray safebox hull
    { w: 0.24, h: 0.045, d: 0.27, x: -0.105, y: 0.525, z: 0.0, hex: 0x2b323b, rz: 0.14, goldGlowWeight: 0.55 }, // reinforced armored lid rim
    { w: 0.05, h: 0.042, d: 0.11, x: -0.11, y: 0.565, z: 0.0, hex: 0x9aa6b4, rz: 0.14, goldGlowWeight: 0.65 }, // mini steel carry handle
    { w: 0.23, h: 0.032, d: 0.265, x: -0.092, y: 0.43, z: 0.0, hex: 0xf5c43d, rz: 0.14, goldGlowWeight: 1.0 }, // gold armored belt trim
    { w: 0.045, h: 0.085, d: 0.085, x: -0.205, y: 0.415, z: 0.0, hex: 0xffd54f, rz: 0.14, goldGlowWeight: 1.0 }, // iconic rear gold padlock clasp
    { w: 0.055, h: 0.022, d: 0.055, x: -0.11, y: 0.552, z: 0.0, hex: 0xffd54f, rz: 0.14, goldGlowWeight: 1.0 }, // top gold seal emblem
  ];

  // Map every part onto charPalette pure-white tile (3,3) so vertex colors define exact crisp colors
  // BOTH when sharing playerRig.material (with charPalette map) AND with a plain vertexColors material!
  const partGeos: BufferGeometry[] = [];
  const partCounts: number[] = [];
  let totalVerts = 0;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    const box = makeCharPart(p.w, p.h, p.d, p.x, p.y, p.z, 3, 3, p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    const nonIdx = box.index ? box.toNonIndexed() : box;
    if (nonIdx !== box) box.dispose();
    const count = nonIdx.getAttribute('position').count;
    partGeos.push(nonIdx);
    partCounts.push(count);
    totalVerts += count;
  }

  const merged = mergeGeometries(partGeos);
  const baseColors = new Float32Array(totalVerts * 3);
  const liveColors = new Float32Array(totalVerts * 3);
  const glowWeights = new Float32Array(totalVerts);

  const tmpColor = new Color();
  let vCursor = 0;
  let glowStart = totalVerts;
  let glowEnd = 0;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    const cnt = partCounts[i]!;
    const gw = p.goldGlowWeight ?? 0;
    tmpColor.setHex(p.hex);
    if (gw > 0) {
      if (vCursor < glowStart) glowStart = vCursor;
      if (vCursor + cnt > glowEnd) glowEnd = vCursor + cnt;
    }
    for (let v = 0; v < cnt; v++) {
      const idx = vCursor + v;
      const p3 = idx * 3;
      baseColors[p3] = tmpColor.r;
      baseColors[p3 + 1] = tmpColor.g;
      baseColors[p3 + 2] = tmpColor.b;
      liveColors[p3] = tmpColor.r;
      liveColors[p3 + 1] = tmpColor.g;
      liveColors[p3 + 2] = tmpColor.b;
      glowWeights[idx] = gw;
    }
    vCursor += cnt;
  }

  const colorAttr = new BufferAttribute(liveColors, 3);
  merged.setAttribute('color', colorAttr);

  const mesh = new Mesh(merged, sharedMaterial);
  mesh.name = 'pet_gosling';
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;

  const setGoldGlow = (glow01: number): void => {
    const g = clampVal(glow01, 0, 1);
    for (let v = glowStart; v < glowEnd; v++) {
      const w = glowWeights[v]!;
      if (w <= 0) continue;
      const p3 = v * 3;
      const boost = g * w;
      // Warm golden shimmer highlight on the steel safebox & gold clasp (no extra material!)
      liveColors[p3] = baseColors[p3]! + boost * (1.38 - baseColors[p3]!) * 0.72;
      liveColors[p3 + 1] = baseColors[p3 + 1]! + boost * (1.06 - baseColors[p3 + 1]!) * 0.68;
      liveColors[p3 + 2] = baseColors[p3 + 2]! + boost * (0.28 - baseColors[p3 + 2]!) * 0.45;
    }
    colorAttr.needsUpdate = true;
  };

  return {
    mesh,
    setGoldGlow,
    dispose() {
      merged.dispose();
    },
  };
}
