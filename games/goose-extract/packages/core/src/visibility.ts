import type {
  AimRayHit,
  DoorEntity,
  MapDef,
  ObstacleBox,
  SurfaceMaterial,
  Vec2,
  VisibilityPolygon,
} from './types.ts';

export interface OccluderRect {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  material: SurfaceMaterial;
  blocksSight: boolean;
  blocksBullet: boolean;
}

export interface BulletRaycastHit {
  hit: boolean;
  x: number;
  z: number;
  nx: number;
  nz: number;
  material: SurfaceMaterial;
  t: number;
}

interface SlabHit {
  t: number;
  nx: number;
  nz: number;
}

const EPSILON = 1e-12;
const CORNER_RAY_OFFSET = 0.0008;
const ANGLE_DEDUP_EPS = 1e-5;
const UNIFORM_RAY_COUNT = 64;
const CONE_EXTRA_SEGMENTS = 24;

export function normalizeAngle(angle: number): number {
  let a = angle;
  const twoPi = Math.PI * 2;
  a = ((a + Math.PI) % twoPi + twoPi) % twoPi - Math.PI;
  return a;
}

export function angleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

/**
 * Collects all sight-blocking occluders: full-height obstacles (blocksSight === true)
 * and CLOSED doors (!door.open). Open doors are excluded.
 */
export function getActiveOccluders(
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): OccluderRect[] {
  const result: OccluderRect[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i]!;
    if (!o.blocksSight) continue;
    result.push({
      id: o.id,
      minX: o.x - o.halfW,
      maxX: o.x + o.halfW,
      minZ: o.z - o.halfD,
      maxZ: o.z + o.halfD,
      material: o.material,
      blocksSight: true,
      blocksBullet: o.blocksBullet,
    });
  }
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i]!;
    if (d.open) continue;
    result.push({
      id: d.id,
      minX: d.x - d.halfW,
      maxX: d.x + d.halfW,
      minZ: d.z - d.halfD,
      maxZ: d.z + d.halfD,
      material: 'metal',
      blocksSight: true,
      blocksBullet: true,
    });
  }
  return result;
}

/**
 * Collects all bullet-blocking occluders: full walls (blocksBullet === true)
 * and CLOSED doors (!door.open).
 */
export function getBulletOccluders(
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): OccluderRect[] {
  const result: OccluderRect[] = [];
  for (let i = 0; i < obstacles.length; i++) {
    const o = obstacles[i]!;
    if (!o.blocksBullet) continue;
    result.push({
      id: o.id,
      minX: o.x - o.halfW,
      maxX: o.x + o.halfW,
      minZ: o.z - o.halfD,
      maxZ: o.z + o.halfD,
      material: o.material,
      blocksSight: o.blocksSight,
      blocksBullet: true,
    });
  }
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i]!;
    if (d.open) continue;
    result.push({
      id: d.id,
      minX: d.x - d.halfW,
      maxX: d.x + d.halfW,
      minZ: d.z - d.halfD,
      maxZ: d.z + d.halfD,
      material: 'metal',
      blocksSight: true,
      blocksBullet: true,
    });
  }
  return result;
}

function intersectSegmentAABB(
  ax: number,
  az: number,
  dx: number,
  dz: number,
  rect: OccluderRect,
): SlabHit | null {
  let txMin = -Infinity;
  let txMax = Infinity;
  let nxEnter = 0;

  if (Math.abs(dx) < EPSILON) {
    if (ax < rect.minX || ax > rect.maxX) {
      return null;
    }
  } else {
    const invDx = 1 / dx;
    let t1 = (rect.minX - ax) * invDx;
    let t2 = (rect.maxX - ax) * invDx;
    let n1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n1 = 1;
    }
    txMin = t1;
    txMax = t2;
    nxEnter = n1;
  }

  let tzMin = -Infinity;
  let tzMax = Infinity;
  let nzEnter = 0;

  if (Math.abs(dz) < EPSILON) {
    if (az < rect.minZ || az > rect.maxZ) {
      return null;
    }
  } else {
    const invDz = 1 / dz;
    let t1 = (rect.minZ - az) * invDz;
    let t2 = (rect.maxZ - az) * invDz;
    let n1 = -1;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
      n1 = 1;
    }
    tzMin = t1;
    tzMax = t2;
    nzEnter = n1;
  }

  const tMin = txMin > tzMin ? txMin : tzMin;
  const tMax = txMax < tzMax ? txMax : tzMax;

  if (tMax < 0 || tMin > 1 || tMin > tMax) {
    return null;
  }

  if (tMin < 0) {
    // Segment starts inside AABB: return immediate hit at t=0 with outward normal to nearest face
    const dLeft = Math.abs(ax - rect.minX);
    const dRight = Math.abs(rect.maxX - ax);
    const dTop = Math.abs(az - rect.minZ);
    const dBot = Math.abs(rect.maxZ - az);
    const minDist = Math.min(dLeft, dRight, dTop, dBot);
    if (minDist === dLeft) return { t: 0, nx: -1, nz: 0 };
    if (minDist === dRight) return { t: 0, nx: 1, nz: 0 };
    if (minDist === dTop) return { t: 0, nx: 0, nz: -1 };
    return { t: 0, nx: 0, nz: 1 };
  }

  if (txMin > tzMin) {
    return { t: tMin, nx: nxEnter, nz: 0 };
  }
  return { t: tMin, nx: 0, nz: nzEnter };
}

/**
 * Exact segment-vs-AABB line-of-sight check.
 * Closed doors strictly block sight; open doors do not.
 */
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): boolean {
  const dx = bx - ax;
  const dz = bz - az;
  if (dx * dx + dz * dz < 1e-10) {
    return true;
  }
  const occluders = getActiveOccluders(obstacles, doors);
  for (let i = 0; i < occluders.length; i++) {
    const hit = intersectSegmentAABB(ax, az, dx, dz, occluders[i]!);
    if (hit !== null && hit.t <= 1) {
      return false;
    }
  }
  return true;
}

/**
 * Exact bullet raycast sharing the exact same obstacle & door state.
 * Full walls and closed doors strictly stop bullets with surface normal & material.
 */
export function raycastBullet(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): BulletRaycastHit {
  const dx = bx - ax;
  const dz = bz - az;
  const occluders = getBulletOccluders(obstacles, doors);

  let bestT = Infinity;
  let bestNx = 0;
  let bestNz = 0;
  let bestMaterial: SurfaceMaterial = 'earth';

  for (let i = 0; i < occluders.length; i++) {
    const rect = occluders[i]!;
    const hit = intersectSegmentAABB(ax, az, dx, dz, rect);
    if (hit !== null && hit.t < bestT) {
      bestT = hit.t;
      bestNx = hit.nx;
      bestNz = hit.nz;
      bestMaterial = rect.material;
    }
  }

  if (bestT <= 1) {
    return {
      hit: true,
      x: ax + dx * bestT,
      z: az + dz * bestT,
      nx: bestNx,
      nz: bestNz,
      material: bestMaterial,
      t: bestT,
    };
  }

  return {
    hit: false,
    x: bx,
    z: bz,
    nx: 0,
    nz: 0,
    material: 'earth',
    t: 1,
  };
}

/**
 * Unified aiming & bullet raycast truth source.
 * Strictly checks all static obstacles with `blocksBullet === true` and all closed doors
 * (`!door.open`, NEVER `openAnim`). `chain_fence` (`blocksBullet: false`) and open doors
 * are passed through cleanly.
 */
export function castAimRay(
  map: MapDef,
  doors: readonly DoorEntity[],
  originX: number,
  originZ: number,
  dirX: number,
  dirZ: number,
  maxDist: number,
): AimRayHit {
  const len = Math.sqrt(dirX * dirX + dirZ * dirZ);
  if (len < EPSILON || maxDist <= 0) {
    return {
      hitX: originX,
      hitZ: originZ,
      distance: 0,
      blocked: false,
    };
  }
  const ux = dirX / len;
  const uz = dirZ / len;
  const endX = originX + ux * maxDist;
  const endZ = originZ + uz * maxDist;

  const hit = raycastBullet(originX, originZ, endX, endZ, map.obstacles, doors);
  if (hit.hit) {
    return {
      hitX: hit.x,
      hitZ: hit.z,
      distance: hit.t * maxDist,
      blocked: true,
    };
  }
  return {
    hitX: endX,
    hitZ: endZ,
    distance: maxDist,
    blocked: false,
  };
}

/**
 * Checks whether point (px, pz) is visible from (originX, originZ) given
 * vision cone + close foot aura + exact obstacle/door line-of-sight.
 */
export function isPointInVision(
  originX: number,
  originZ: number,
  aimYaw: number,
  sightRange: number,
  halfConeRad: number,
  footAuraRadius: number,
  px: number,
  pz: number,
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): boolean {
  const dx = px - originX;
  const dz = pz - originZ;
  const distSq = dx * dx + dz * dz;
  const maxR = Math.max(sightRange, footAuraRadius);
  if (distSq > maxR * maxR) {
    return false;
  }

  const inFootAura = distSq <= footAuraRadius * footAuraRadius;
  if (!inFootAura) {
    if (distSq > sightRange * sightRange) {
      return false;
    }
    const pointAngle = Math.atan2(dz, dx);
    if (Math.abs(angleDelta(aimYaw, pointAngle)) > halfConeRad) {
      return false;
    }
  }

  return hasLineOfSight(originX, originZ, px, pz, obstacles, doors);
}

/**
 * Computes exact 2D obstacle-occluded visibility polygon around (originX, originZ).
 * Casts corner rays at angle +/- 0.0008 rad to every in-range occluder vertex plus
 * uniform 360-degree fill rays and cone boundary rays for zero-flicker wall corners
 * and narrow doorways.
 */
export function computeVisibilityPolygon(
  originX: number,
  originZ: number,
  aimYaw: number,
  sightRange: number,
  halfConeRad: number,
  footAuraRadius: number,
  obstacles: readonly ObstacleBox[],
  doors: readonly DoorEntity[],
): VisibilityPolygon {
  const maxR = Math.max(sightRange, footAuraRadius);
  const allOccluders = getActiveOccluders(obstacles, doors);
  const nearOccluders: OccluderRect[] = [];
  const cullRadius = maxR + 1.0;

  for (let i = 0; i < allOccluders.length; i++) {
    const r = allOccluders[i]!;
    const cx = Math.max(r.minX, Math.min(originX, r.maxX));
    const cz = Math.max(r.minZ, Math.min(originZ, r.maxZ));
    const dx = cx - originX;
    const dz = cz - originZ;
    if (dx * dx + dz * dz <= cullRadius * cullRadius) {
      nearOccluders.push(r);
    }
  }

  const rawAngles: number[] = [];

  // 1. Uniform 360-degree fill rays for smooth outer circle & foot aura clipping
  for (let i = 0; i < UNIFORM_RAY_COUNT; i++) {
    rawAngles.push(-Math.PI + (i / UNIFORM_RAY_COUNT) * Math.PI * 2);
  }

  // 2. Extra cone arc rays + exact cone boundary rays
  const coneStart = aimYaw - halfConeRad;
  const coneEnd = aimYaw + halfConeRad;
  rawAngles.push(normalizeAngle(coneStart - CORNER_RAY_OFFSET));
  rawAngles.push(normalizeAngle(coneStart));
  rawAngles.push(normalizeAngle(coneStart + CORNER_RAY_OFFSET));
  rawAngles.push(normalizeAngle(coneEnd - CORNER_RAY_OFFSET));
  rawAngles.push(normalizeAngle(coneEnd));
  rawAngles.push(normalizeAngle(coneEnd + CORNER_RAY_OFFSET));

  for (let i = 1; i < CONE_EXTRA_SEGMENTS; i++) {
    const frac = i / CONE_EXTRA_SEGMENTS;
    rawAngles.push(normalizeAngle(coneStart + (coneEnd - coneStart) * frac));
  }

  // 3. Exact corner rays (+/- 0.0008 rad) to all 4 corners of every near occluder
  for (let i = 0; i < nearOccluders.length; i++) {
    const r = nearOccluders[i]!;
    const cornersX = [r.minX, r.maxX, r.maxX, r.minX];
    const cornersZ = [r.minZ, r.minZ, r.maxZ, r.maxZ];
    for (let c = 0; c < 4; c++) {
      const ang = Math.atan2(cornersZ[c]! - originZ, cornersX[c]! - originX);
      rawAngles.push(normalizeAngle(ang - CORNER_RAY_OFFSET));
      rawAngles.push(normalizeAngle(ang));
      rawAngles.push(normalizeAngle(ang + CORNER_RAY_OFFSET));
    }
  }

  // Sort ascending in [-PI, PI) and deduplicate near-identical angles
  rawAngles.sort((a, b) => a - b);

  const vertices: Vec2[] = [];
  let prevAngle = -Infinity;

  for (let i = 0; i < rawAngles.length; i++) {
    const angle = rawAngles[i]!;
    if (angle - prevAngle < ANGLE_DEDUP_EPS) {
      continue;
    }
    prevAngle = angle;

    const dirX = Math.cos(angle) * maxR;
    const dirZ = Math.sin(angle) * maxR;

    let bestT = 1;
    for (let j = 0; j < nearOccluders.length; j++) {
      const hit = intersectSegmentAABB(originX, originZ, dirX, dirZ, nearOccluders[j]!);
      if (hit !== null && hit.t < bestT) {
        bestT = hit.t;
      }
    }

    vertices.push({
      x: originX + dirX * bestT,
      z: originZ + dirZ * bestT,
    });
  }

  return {
    originX,
    originZ,
    aimYaw,
    sightRange,
    halfConeRad,
    footAuraRadius,
    vertices,
  };
}
