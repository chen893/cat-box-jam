import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  type Texture,
} from 'three';
import {
  getArchipelagoSDF,
  type ArchipelagoMap,
  type BlackHoleEntity,
  type EnemyKind,
  type EnemyState,
  type PropKind,
} from '@aurora-voxel/core';

const MAX_DEBRIS = 380;
const MAX_SPARKS = 160;
const MAX_RINGS = 28;
const MAX_STARBURSTS = 24;
const MAX_GLOW_QUADS = 36;
const MAX_AFTERIMAGES = 12;
const MAX_TRANSIENT_SEGS = 128;
const MAX_TOTAL_LINE_SEGS = 192;
const SLASH_POOL_SIZE = 1;
const SLASH_SEGS = 24;
const CONE_SEGS = 24;

interface SlashRibbonSlot {
  mesh: Mesh;
  geo: BufferGeometry;
  posAttr: BufferAttribute;
  colAttr: BufferAttribute;
  baseR: number;
  baseG: number;
  baseB: number;
  baseOpacity: number;
  range: number;
  halfArc: number;
  age: number;
  maxAge: number;
  active: boolean;
}

interface RingSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  r: number;
  g: number;
  b: number;
  endScale: number;
  age: number;
  maxAge: number;
}

interface StarburstSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  rotY: number;
  r: number;
  g: number;
  b: number;
  startScale: number;
  endScale: number;
  age: number;
  maxAge: number;
}

interface GlowQuadSlot {
  active: boolean;
  mode: 'static' | 'homing_orb' | 'suck';
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  cx: number;
  cy: number;
  cz: number;
  r: number;
  g: number;
  b: number;
  baseScale: number;
  age: number;
  duration: number;
  onArrive?: () => void;
}

interface AfterimageSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  rotY: number;
  age: number;
  maxAge: number;
}

interface TransientLineSeg {
  active: boolean;
  x1: number;
  y1: number;
  z1: number;
  x2: number;
  y2: number;
  z2: number;
  r: number;
  g: number;
  b: number;
  age: number;
  maxAge: number;
}

interface BlackHoleVisual {
  group: Group;
  ringOuter: Mesh;
  ringInner: Mesh;
  core: Mesh;
}

function buildMergedStarburstGeometry(): BufferGeometry {
  const parts: Array<{ geo: BufferGeometry; rx: number }> = [
    { geo: new PlaneGeometry(2.8, 0.24), rx: -0.78 },
    { geo: new PlaneGeometry(0.24, 2.8), rx: -0.78 },
    { geo: new SphereGeometry(0.32, 8, 6), rx: 0 },
  ];
  let vTotal = 0;
  let iTotal = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i]!;
    if (p.rx !== 0) p.geo.rotateX(p.rx);
    vTotal += p.geo.getAttribute('position').count;
    iTotal += p.geo.getIndex()!.count;
  }
  const pos = new Float32Array(vTotal * 3);
  const idx = new Uint16Array(iTotal);
  let vOff = 0;
  let iOff = 0;
  for (let i = 0; i < parts.length; i++) {
    const g = parts[i]!.geo;
    const pa = g.getAttribute('position') as BufferAttribute;
    const ia = g.getIndex()!;
    pos.set(pa.array as Float32Array, vOff * 3);
    for (let k = 0; k < ia.count; k++) {
      idx[iOff + k] = (ia.array as Uint16Array)[k]! + vOff;
    }
    vOff += pa.count;
    iOff += ia.count;
    g.dispose();
  }
  const merged = new BufferGeometry();
  merged.setAttribute('position', new BufferAttribute(pos, 3));
  merged.setIndex(new BufferAttribute(idx, 1));
  return merged;
}

export class FxSystem {
  readonly group = new Group();
  private map: ArchipelagoMap;
  private unlockedStage = 1;

  // 1. Batched Non-Uniform Voxel Debris & Shell Casings (1 Draw Call)
  private readonly debrisMesh: InstancedMesh;
  private readonly px = new Float32Array(MAX_DEBRIS);
  private readonly py = new Float32Array(MAX_DEBRIS);
  private readonly pz = new Float32Array(MAX_DEBRIS);
  private readonly vx = new Float32Array(MAX_DEBRIS);
  private readonly vy = new Float32Array(MAX_DEBRIS);
  private readonly vz = new Float32Array(MAX_DEBRIS);
  private readonly rx = new Float32Array(MAX_DEBRIS);
  private readonly ry = new Float32Array(MAX_DEBRIS);
  private readonly rz = new Float32Array(MAX_DEBRIS);
  private readonly avx = new Float32Array(MAX_DEBRIS);
  private readonly avz = new Float32Array(MAX_DEBRIS);
  private readonly sx = new Float32Array(MAX_DEBRIS);
  private readonly sy = new Float32Array(MAX_DEBRIS);
  private readonly sz = new Float32Array(MAX_DEBRIS);
  private readonly bounce = new Float32Array(MAX_DEBRIS);
  private readonly age = new Float32Array(MAX_DEBRIS);
  private readonly maxAge = new Float32Array(MAX_DEBRIS);
  private readonly sleepTime = new Float32Array(MAX_DEBRIS);
  private readonly active = new Uint8Array(MAX_DEBRIS);
  private readonly baseR = new Float32Array(MAX_DEBRIS);
  private readonly baseG = new Float32Array(MAX_DEBRIS);
  private readonly baseB = new Float32Array(MAX_DEBRIS);
  private nextDebrisSlot = 0;

  // 2. Batched Stretched Impact Sparks & Wind/Suction Streamlines (1 Draw Call)
  private readonly sparkMesh: InstancedMesh;
  private readonly spX = new Float32Array(MAX_SPARKS);
  private readonly spY = new Float32Array(MAX_SPARKS);
  private readonly spZ = new Float32Array(MAX_SPARKS);
  private readonly spVx = new Float32Array(MAX_SPARKS);
  private readonly spVy = new Float32Array(MAX_SPARKS);
  private readonly spVz = new Float32Array(MAX_SPARKS);
  private readonly spGrav = new Float32Array(MAX_SPARKS);
  private readonly spLenMul = new Float32Array(MAX_SPARKS);
  private readonly spAge = new Float32Array(MAX_SPARKS);
  private readonly spMaxAge = new Float32Array(MAX_SPARKS);
  private readonly spActive = new Uint8Array(MAX_SPARKS);
  private nextSparkSlot = 0;

  // 3. Batched Expanding Shockwave Rings (MAX_RINGS -> 1 Draw Call!)
  private readonly ringInst: InstancedMesh;
  private readonly ringSlots: RingSlot[] = [];
  private nextRingCursor = 0;

  // 4. Batched 3D Starbursts & Muzzle Flash Cores (MAX_STARBURSTS -> 1 Draw Call!)
  private readonly starburstInst: InstancedMesh;
  private readonly starburstSlots: StarburstSlot[] = [];
  private nextStarburstCursor = 0;

  // 5. Batched Soft Glow Halos, Stardust Return Orbs & Charge Particles (MAX_GLOW_QUADS -> 1 Draw Call!)
  private readonly glowQuadInst: InstancedMesh;
  private readonly glowQuadSlots: GlowQuadSlot[] = [];
  private nextGlowCursor = 0;

  // 6. Batched Dash Afterimage Ghosts (MAX_AFTERIMAGES -> 1 Draw Call!)
  private readonly afterimageInst: InstancedMesh;
  private readonly afterimageSlots: AfterimageSlot[] = [];
  private nextAfterimageCursor = 0;

  // 7. Unified Dynamic LineSegments for Sniper Lasers, Rail Beams, Mirror Beams & Chain Lightning (1 Draw Call!)
  private readonly beamSegments: LineSegments;
  private readonly beamGeo: BufferGeometry;
  private readonly beamPosAttr: BufferAttribute;
  private readonly beamColAttr: BufferAttribute;
  private readonly beamMat: LineBasicMaterial;
  private readonly transientSegs: TransientLineSeg[] = [];
  private nextTransientSegCursor = 0;
  private liveSniperSegCount = 0;

  // 8. Pre-allocated Merged Crescent Slash Ribbons (0 runtime allocations)
  private readonly slashPool: SlashRibbonSlot[] = [];
  private nextSlashCursor = 0;

  // 9. Pooled Boss Slam Ring, Boss Suction/Sweep Cone & Black Hole Vortexes
  private readonly bossSlamGroup = new Group();
  private readonly bossSlamOuter: Mesh;
  private readonly bossSlamFill: Mesh;
  private readonly bossSlamFillMat: MeshBasicMaterial;
  private readonly bossSlamOuterMat: MeshBasicMaterial;

  private readonly bossConeMesh: Mesh;
  private readonly bossConeGeo: BufferGeometry;
  private readonly bossConePosAttr: BufferAttribute;
  private readonly bossConeMat: MeshBasicMaterial;

  private readonly blackHolePool: BlackHoleVisual[] = [];
  private readonly bhCoreGeo = new SphereGeometry(0.62, 14, 14);
  private readonly bhOuterRingGeo = new RingGeometry(0.75, 1.0, 28).rotateX(-Math.PI / 2);
  private readonly bhInnerRingGeo = new RingGeometry(0.35, 0.55, 24).rotateX(-Math.PI / 2);
  private readonly bhCoreMat = new MeshBasicMaterial({ color: 0x0b0820 });
  private readonly bhOuterMat = new MeshBasicMaterial({
    color: 0x9b5cff,
    transparent: true,
    opacity: 0.72,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  private readonly bhInnerMat = new MeshBasicMaterial({
    color: 0x4df0e6,
    transparent: true,
    opacity: 0.85,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });

  private readonly dummy = new Object3D();
  private readonly tmpCol = new Color();
  private randState = 987654321;

  constructor(map: ArchipelagoMap, glowTex: Texture) {
    this.map = map;
    this.group.name = 'celestial-fx';

    // 1. Debris InstancedMesh
    const debrisGeo = new BoxGeometry(1, 1, 1);
    const debrisMat = new MeshLambertMaterial({ color: 0xffffff });
    this.debrisMesh = new InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.visible = false;
    this.debrisMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, this.tmpCol.setHex(0xffffff));
    }
    this.group.add(this.debrisMesh);

    // 2. Spark, Wind-Streak & Dash-Afterimage InstancedMesh (1 DC!)
    const sparkGeo = new BoxGeometry(0.065, 0.065, 0.44);
    const sparkMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS + MAX_AFTERIMAGES);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.visible = false;
    this.sparkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_SPARKS + MAX_AFTERIMAGES; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpCol.setHex(0xffffff));
    }
    this.group.add(this.sparkMesh);

    // 3. Shockwave Ring InstancedMesh (1 DC for all shock rings!)
    const ringGeo = new RingGeometry(0.86, 1.0, 32).rotateX(-Math.PI / 2);
    const ringMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.ringInst = new InstancedMesh(ringGeo, ringMat, MAX_RINGS);
    this.ringInst.frustumCulled = false;
    this.ringInst.count = 0;
    this.ringInst.visible = false;
    this.ringInst.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_RINGS; i++) {
      this.ringInst.setColorAt(i, this.tmpCol.setHex(0xffffff));
      this.ringSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        rotX: 0,
        rotY: 0,
        r: 1,
        g: 1,
        b: 1,
        endScale: 1,
        age: 0,
        maxAge: 0.2,
      });
    }
    this.group.add(this.ringInst);

    // 4. Starburst & Muzzle Core InstancedMesh (1 DC!)
    const starGeo = buildMergedStarburstGeometry();
    const starMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.starburstInst = new InstancedMesh(starGeo, starMat, MAX_STARBURSTS);
    this.starburstInst.frustumCulled = false;
    this.starburstInst.count = 0;
    this.starburstInst.visible = false;
    this.starburstInst.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_STARBURSTS; i++) {
      this.starburstInst.setColorAt(i, this.tmpCol.setHex(0xffffff));
      this.starburstSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        r: 1,
        g: 1,
        b: 1,
        startScale: 1,
        endScale: 1.5,
        age: 0,
        maxAge: 0.1,
      });
    }
    this.group.add(this.starburstInst);

    // 5. Soft Glow Quad InstancedMesh (muzzle halo + abyss stardust orbs + charge orbs -> 1 DC!)
    const glowGeo = new PlaneGeometry(1, 1);
    const glowMat = new MeshBasicMaterial({
      map: glowTex,
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.glowQuadInst = new InstancedMesh(glowGeo, glowMat, MAX_GLOW_QUADS);
    this.glowQuadInst.frustumCulled = false;
    this.glowQuadInst.count = 0;
    this.glowQuadInst.visible = false;
    this.glowQuadInst.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_GLOW_QUADS; i++) {
      this.glowQuadInst.setColorAt(i, this.tmpCol.setHex(0xffffff));
      this.glowQuadSlots.push({
        active: false,
        mode: 'static',
        x: 0,
        y: 0,
        z: 0,
        sx: 0,
        sy: 0,
        sz: 0,
        cx: 0,
        cy: 0,
        cz: 0,
        r: 1,
        g: 1,
        b: 1,
        baseScale: 1,
        age: 0,
        duration: 0.1,
      });
    }
    this.group.add(this.glowQuadInst);

    // 6. Dash Afterimage InstancedMesh (1 DC only while dashing!)
    const afterGeo = new BoxGeometry(0.68, 1.35, 0.52);
    const afterMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.afterimageInst = new InstancedMesh(afterGeo, afterMat, MAX_AFTERIMAGES);
    this.afterimageInst.frustumCulled = false;
    this.afterimageInst.count = 0;
    this.afterimageInst.visible = false;
    this.afterimageInst.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      this.afterimageInst.setColorAt(i, this.tmpCol.setHex(0x4df0e6));
      this.afterimageSlots.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        age: 0,
        maxAge: 0.16,
      });
    }
    this.group.add(this.afterimageInst);

    // 7. Unified LineSegments for ALL Lasers, Rail Beams, Mirror Refractions & Lightning (1 DC!)
    this.beamGeo = new BufferGeometry();
    this.beamPosAttr = new BufferAttribute(new Float32Array(MAX_TOTAL_LINE_SEGS * 2 * 3), 3);
    this.beamColAttr = new BufferAttribute(new Float32Array(MAX_TOTAL_LINE_SEGS * 2 * 3), 3);
    this.beamPosAttr.setUsage(DynamicDrawUsage);
    this.beamColAttr.setUsage(DynamicDrawUsage);
    this.beamGeo.setAttribute('position', this.beamPosAttr);
    this.beamGeo.setAttribute('color', this.beamColAttr);
    this.beamGeo.setDrawRange(0, 0);
    this.beamMat = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.beamSegments = new LineSegments(this.beamGeo, this.beamMat);
    this.beamSegments.frustumCulled = false;
    this.beamSegments.visible = false;
    this.group.add(this.beamSegments);
    for (let i = 0; i < MAX_TRANSIENT_SEGS; i++) {
      this.transientSegs.push({
        active: false,
        x1: 0,
        y1: 0,
        z1: 0,
        x2: 0,
        y2: 0,
        z2: 0,
        r: 1,
        g: 1,
        b: 1,
        age: 0,
        maxAge: 0.14,
      });
    }

    // 8. Pre-allocated Merged Crescent Slash Ribbons (outer body + inner white razor in 1 Mesh!)
    const vertPerLayer = (SLASH_SEGS + 1) * 2;
    const slashIndices: number[] = [];
    for (let layer = 0; layer < 2; layer++) {
      const base = layer * vertPerLayer;
      for (let i = 0; i < SLASH_SEGS; i++) {
        const a = base + i * 2;
        slashIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    for (let s = 0; s < SLASH_POOL_SIZE; s++) {
      const geo = new BufferGeometry();
      const posAttr = new BufferAttribute(new Float32Array(vertPerLayer * 2 * 3), 3);
      const colAttr = new BufferAttribute(new Float32Array(vertPerLayer * 2 * 3), 3);
      posAttr.setUsage(DynamicDrawUsage);
      colAttr.setUsage(DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', colAttr);
      geo.setIndex(slashIndices);
      const mat = new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1.0,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new Mesh(geo, mat);
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      this.slashPool.push({
        mesh,
        geo,
        posAttr,
        colAttr,
        baseR: 0.3,
        baseG: 0.94,
        baseB: 0.9,
        baseOpacity: 0.92,
        range: 3.45,
        halfArc: 1.3,
        age: 0,
        maxAge: 0.22,
        active: false,
      });
    }

    // 9. Boss Slam Danger Ring & Boss Suction/Judgment Cone Warning
    this.bossSlamOuterMat = new MeshBasicMaterial({
      color: 0xff3e6c,
      transparent: true,
      opacity: 0.92,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.bossSlamOuter = new Mesh(new RingGeometry(0.92, 1.0, 40).rotateX(-Math.PI / 2), this.bossSlamOuterMat);
    this.bossSlamFillMat = new MeshBasicMaterial({
      color: 0xff3e6c,
      transparent: true,
      opacity: 0.28,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.bossSlamFill = new Mesh(new PlaneGeometry(2.0, 2.0).rotateX(-Math.PI / 2), this.bossSlamFillMat);
    // Use CircleGeometry-like vertices on bossSlamFill
    this.bossSlamFill.geometry.dispose();
    const slamCirclePos = new Float32Array((36 + 2) * 3);
    const slamCircleIdx: number[] = [];
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      slamCirclePos[(i + 1) * 3] = Math.cos(a);
      slamCirclePos[(i + 1) * 3 + 1] = 0;
      slamCirclePos[(i + 1) * 3 + 2] = Math.sin(a);
      if (i < 36) slamCircleIdx.push(0, i + 2, i + 1);
    }
    const slamFillGeo = new BufferGeometry();
    slamFillGeo.setAttribute('position', new BufferAttribute(slamCirclePos, 3));
    slamFillGeo.setIndex(slamCircleIdx);
    this.bossSlamFill.geometry = slamFillGeo;
    this.bossSlamGroup.add(this.bossSlamOuter, this.bossSlamFill);
    this.bossSlamGroup.visible = false;
    this.group.add(this.bossSlamGroup);

    this.bossConeGeo = new BufferGeometry();
    this.bossConePosAttr = new BufferAttribute(new Float32Array((CONE_SEGS + 2) * 3), 3);
    this.bossConePosAttr.setUsage(DynamicDrawUsage);
    const coneIdx: number[] = [];
    for (let i = 0; i < CONE_SEGS; i++) {
      coneIdx.push(0, i + 2, i + 1);
    }
    this.bossConeGeo.setAttribute('position', this.bossConePosAttr);
    this.bossConeGeo.setIndex(coneIdx);
    this.bossConeMat = new MeshBasicMaterial({
      color: 0xff8c38,
      transparent: true,
      opacity: 0.34,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.bossConeMesh = new Mesh(this.bossConeGeo, this.bossConeMat);
    this.bossConeMesh.frustumCulled = false;
    this.bossConeMesh.visible = false;
    this.group.add(this.bossConeMesh);

    for (let i = 0; i < 3; i++) {
      const g = new Group();
      const core = new Mesh(this.bhCoreGeo, this.bhCoreMat);
      core.position.y = 0.75;
      const ringOuter = new Mesh(this.bhOuterRingGeo, this.bhOuterMat);
      ringOuter.position.y = 0.14;
      const ringInner = new Mesh(this.bhInnerRingGeo, this.bhInnerMat);
      ringInner.position.y = 0.28;
      g.add(core, ringOuter, ringInner);
      g.visible = false;
      this.group.add(g);
      this.blackHolePool.push({ group: g, ringOuter, ringInner, core });
    }
  }

  private rand(): number {
    let t = (this.randState += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  getActiveDebrisCount(): number {
    let n = 0;
    for (let i = 0; i < MAX_DEBRIS; i++) if (this.active[i]) n++;
    return n;
  }

  setMap(map: ArchipelagoMap, unlockedStage = 1): void {
    this.map = map;
    this.unlockedStage = unlockedStage;
    this.resetTransient();
  }

  setUnlockedStage(unlockedStage: number): void {
    this.unlockedStage = unlockedStage;
  }

  private pushTransientLineSeg(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    colorHex: number,
    maxAge: number,
  ): void {
    const slot = this.transientSegs[this.nextTransientSegCursor]!;
    this.nextTransientSegCursor = (this.nextTransientSegCursor + 1) % MAX_TRANSIENT_SEGS;
    this.tmpCol.setHex(colorHex);
    slot.active = true;
    slot.x1 = x1;
    slot.y1 = y1;
    slot.z1 = z1;
    slot.x2 = x2;
    slot.y2 = y2;
    slot.z2 = z2;
    slot.r = this.tmpCol.r;
    slot.g = this.tmpCol.g;
    slot.b = this.tmpCol.b;
    slot.age = 0;
    slot.maxAge = maxAge;
  }

  /** Pooled crimson laser sightlines for aiming Snipers & Boss Judgment Beams (merged into 1 LineSegments DC!) */
  syncSniperLasers(enemies: readonly EnemyState[], time: number): void {
    const posArr = this.beamPosAttr.array as Float32Array;
    const colArr = this.beamColAttr.array as Float32Array;
    let segIdx = 0;
    const maxSniperSegs = MAX_TOTAL_LINE_SEGS - MAX_TRANSIENT_SEGS;

    for (let i = 0; i < enemies.length && segIdx < maxSniperSegs; i++) {
      const e = enemies[i]!;
      if (!e.alive || e.falling || e.telegraphTimer <= 0) continue;
      if (e.kind === 'sniper') {
        const base = segIdx * 6;
        posArr[base] = e.x + e.sniperAimX * 0.6;
        posArr[base + 1] = 1.15;
        posArr[base + 2] = e.z + e.sniperAimZ * 0.6;
        posArr[base + 3] = e.x + e.sniperAimX * 26;
        posArr[base + 4] = 1.05;
        posArr[base + 5] = e.z + e.sniperAimZ * 26;
        const lockedWhite = e.sniperLocked && Math.sin(time * 55) > 0;
        const r = 1.0;
        const g = lockedWhite ? 0.95 : 0.16;
        const b = lockedWhite ? 0.98 : 0.37;
        const intensity = e.sniperLocked ? 1.0 : 0.72;
        colArr[base] = r * intensity;
        colArr[base + 1] = g * intensity;
        colArr[base + 2] = b * intensity;
        colArr[base + 3] = r * intensity * 0.35;
        colArr[base + 4] = g * intensity * 0.35;
        colArr[base + 5] = b * intensity * 0.35;
        segIdx++;
      } else if (e.kind === 'boss' && e.bossTelegraphKind === 'judgment_sweep') {
        const baseA = Math.atan2(e.facingZ, e.facingX);
        for (const side of [-0.36, 0.36]) {
          if (segIdx >= maxSniperSegs) break;
          const a = baseA + side;
          const dx = Math.cos(a);
          const dz = Math.sin(a);
          const base = segIdx * 6;
          posArr[base] = e.x + dx * 1.6;
          posArr[base + 1] = 1.45;
          posArr[base + 2] = e.z + dz * 1.6;
          posArr[base + 3] = e.x + dx * 28;
          posArr[base + 4] = 1.05;
          posArr[base + 5] = e.z + dz * 28;
          colArr[base] = 1.0;
          colArr[base + 1] = 0.85;
          colArr[base + 2] = 0.32;
          colArr[base + 3] = 0.95;
          colArr[base + 4] = 0.25;
          colArr[base + 5] = 0.18;
          segIdx++;
        }
      }
    }
    this.liveSniperSegCount = segIdx;
  }

  resetTransient(): void {
    this.active.fill(0);
    this.spActive.fill(0);
    this.debrisMesh.visible = false;
    this.sparkMesh.visible = false;

    for (let i = 0; i < this.ringSlots.length; i++) this.ringSlots[i]!.active = false;
    this.ringInst.count = 0;
    this.ringInst.visible = false;

    for (let i = 0; i < this.starburstSlots.length; i++) this.starburstSlots[i]!.active = false;
    this.starburstInst.count = 0;
    this.starburstInst.visible = false;

    for (let i = 0; i < this.glowQuadSlots.length; i++) {
      this.glowQuadSlots[i]!.active = false;
      this.glowQuadSlots[i]!.onArrive = undefined;
    }
    this.glowQuadInst.count = 0;
    this.glowQuadInst.visible = false;

    for (let i = 0; i < this.afterimageSlots.length; i++) this.afterimageSlots[i]!.active = false;
    this.afterimageInst.count = 0;
    this.afterimageInst.visible = false;

    for (let i = 0; i < this.transientSegs.length; i++) this.transientSegs[i]!.active = false;
    this.liveSniperSegCount = 0;
    this.beamGeo.setDrawRange(0, 0);
    this.beamSegments.visible = false;

    for (let i = 0; i < this.slashPool.length; i++) {
      this.slashPool[i]!.active = false;
      this.slashPool[i]!.mesh.visible = false;
    }

    for (const bh of this.blackHolePool) bh.group.visible = false;
    this.bossSlamGroup.visible = false;
    this.bossConeMesh.visible = false;
  }

  /** Jagged cyan-white 3D electric chain lightning bolt (written into shared LineSegments!) */
  spawnLightningArc(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, colorHex = 0x7affff): void {
    const segs = 6;
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = -dz / len;
    const perpZ = dx / len;
    let prevX = x1;
    let prevY = y1;
    let prevZ = z1;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === segs ? 0 : (this.rand() - 0.5) * 0.72;
      const arcLift = Math.sin(t * Math.PI) * 0.42 + (i === segs ? 0 : (this.rand() - 0.5) * 0.25);
      const nx = x1 + dx * t + perpX * jitter;
      const ny = y1 + (y2 - y1) * t + arcLift;
      const nz = z1 + dz * t + perpZ * jitter;
      this.pushTransientLineSeg(prevX, prevY, prevZ, nx, ny, nz, colorHex, 0.16);
      prevX = nx;
      prevY = ny;
      prevZ = nz;
    }
  }

  /** Crisp straight laser / mirror-refraction beam tracer */
  spawnRailBeam(
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    colorHex = 0x9ffffc,
  ): void {
    this.pushTransientLineSeg(x1, y1, z1, x2, y2, z2, colorHex, 0.16);
    this.pushTransientLineSeg(x1, y1 + 0.04, z1, x2, y2 + 0.04, z2, 0xffffff, 0.12);
    this.spawnShockRing(x2, y2 * 0.25, z2, colorHex, 1.4, 0.16);
  }

  /** Sync pooled swirling 3D black hole vortexes */
  syncBlackHoles(blackHoles: readonly BlackHoleEntity[], time: number): void {
    for (let i = 0; i < this.blackHolePool.length; i++) {
      const vis = this.blackHolePool[i]!;
      const bh = blackHoles[i];
      if (!bh) {
        vis.group.visible = false;
        continue;
      }
      vis.group.visible = true;
      vis.group.position.set(bh.x, 0, bh.z);
      const lifeRatio = Math.min(1, bh.life / Math.max(0.01, bh.maxLife));
      const pulse = 1 + Math.sin(time * 24) * 0.08;
      const outerScale = bh.radius * (0.94 - lifeRatio * 0.18) * pulse;
      vis.ringOuter.scale.set(outerScale, 1, outerScale);
      vis.ringOuter.rotation.y = time * 4.5;
      const innerScale = bh.radius * 0.55 * (1 - lifeRatio * 0.35);
      vis.ringInner.scale.set(innerScale, 1, innerScale);
      vis.ringInner.rotation.y = -time * 7.5;
      vis.core.scale.setScalar(0.85 + lifeRatio * 0.65);
    }
  }

  /** Sync Boss Ground Slam expanding red danger telegraph ring */
  syncBossSlamWarning(x: number, z: number, radius: number, progress: number, active: boolean): void {
    this.bossSlamGroup.visible = active;
    if (!active) return;
    this.bossSlamGroup.position.set(x, 0.07, z);
    this.bossSlamOuter.scale.set(radius, 1, radius);
    const fillScale = Math.max(0.12, progress) * radius;
    this.bossSlamFill.scale.set(fillScale, 1, fillScale);
    this.bossSlamFillMat.opacity = 0.18 + progress * 0.32;
    this.bossSlamOuterMat.opacity = 0.72 + Math.sin(progress * 28) * 0.22;
  }

  /** Sync Boss Directional Suction / Judgment Sector Cone Warning (e.g. Glaze Toad Inhale Cone!) */
  syncBossConeWarning(
    x: number,
    z: number,
    dirX: number,
    dirZ: number,
    halfArcRad: number,
    radius: number,
    colorHex: number,
    progress: number,
    active: boolean,
  ): void {
    this.bossConeMesh.visible = active;
    if (!active) return;
    const arr = this.bossConePosAttr.array as Float32Array;
    arr[0] = x;
    arr[1] = 0.08;
    arr[2] = z;
    const baseAngle = Math.atan2(dirZ, dirX);
    for (let i = 0; i <= CONE_SEGS; i++) {
      const f = i / CONE_SEGS - 0.5;
      const a = baseAngle + f * halfArcRad * 2;
      const idx = (i + 1) * 3;
      arr[idx] = x + Math.cos(a) * radius;
      arr[idx + 1] = 0.08;
      arr[idx + 2] = z + Math.sin(a) * radius;
    }
    this.bossConePosAttr.needsUpdate = true;
    this.bossConeMat.color.setHex(colorHex);
    this.bossConeMat.opacity = 0.22 + Math.sin(progress * 24) * 0.08;
  }

  private allocGlowQuad(): GlowQuadSlot {
    const slot = this.glowQuadSlots[this.nextGlowCursor]!;
    this.nextGlowCursor = (this.nextGlowCursor + 1) % MAX_GLOW_QUADS;
    slot.onArrive = undefined;
    return slot;
  }

  private allocStarburst(): StarburstSlot {
    const slot = this.starburstSlots[this.nextStarburstCursor]!;
    this.nextStarburstCursor = (this.nextStarburstCursor + 1) % MAX_STARBURSTS;
    return slot;
  }

  /** Pooled directional muzzle flash + brass shell casing ejection (ZERO runtime Mesh/Material creation!) */
  spawnMuzzleFlash(x: number, y: number, z: number, dirX: number, dirZ: number, overcharge: boolean): void {
    const color = overcharge ? 0xffe066 : 0x6df7f0;
    const sb = this.allocStarburst();
    this.tmpCol.setHex(color);
    sb.active = true;
    sb.x = x + dirX * 0.22;
    sb.y = y;
    sb.z = z + dirZ * 0.22;
    sb.rotY = Math.atan2(dirX, dirZ);
    sb.r = this.tmpCol.r;
    sb.g = this.tmpCol.g;
    sb.b = this.tmpCol.b;
    sb.startScale = overcharge ? 0.62 : 0.44;
    sb.endScale = overcharge ? 0.92 : 0.64;
    sb.age = 0;
    sb.maxAge = overcharge ? 0.068 : 0.048;

    // Eject warm golden brass shell casing into debris pool
    const idx = this.nextDebrisSlot;
    this.nextDebrisSlot = (this.nextDebrisSlot + 1) % MAX_DEBRIS;
    const rightX = -dirZ;
    const rightZ = dirX;
    this.px[idx] = x - dirX * 0.25;
    this.py[idx] = y;
    this.pz[idx] = z - dirZ * 0.25;
    this.vx[idx] = rightX * (2.6 + this.rand() * 1.4) - dirX * 0.6;
    this.vy[idx] = 3.8 + this.rand() * 1.3;
    this.vz[idx] = rightZ * (2.6 + this.rand() * 1.4) - dirZ * 0.6;
    this.rx[idx] = this.rand() * 6;
    this.ry[idx] = this.rand() * 6;
    this.rz[idx] = this.rand() * 6;
    this.avx[idx] = (this.rand() - 0.5) * 26;
    this.avz[idx] = (this.rand() - 0.5) * 26;
    this.sx[idx] = 0.08;
    this.sy[idx] = 0.06;
    this.sz[idx] = 0.17;
    this.bounce[idx] = 0.54;
    this.age[idx] = 0;
    this.maxAge[idx] = 1.6;
    this.sleepTime[idx] = 0;
    this.active[idx] = 1;
    this.tmpCol.setHex(0xf5c676);
    this.baseR[idx] = this.tmpCol.r;
    this.baseG[idx] = this.tmpCol.g;
    this.baseB[idx] = this.tmpCol.b;
    this.debrisMesh.setColorAt(idx, this.tmpCol);
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  /** Non-uniform 3-tier ceramic shards, travertine blocks & fine rubble */
  spawnPropDebris(
    x: number,
    z: number,
    kind: PropKind,
    dirX: number,
    dirZ: number,
    count: number,
    power: number,
  ): void {
    const palettes: Record<PropKind, number[]> = {
      jar: [0xe8e2d5, 0x2b6cb0, 0xc9523b, 0xd98a36, 0xf5c676],
      pillar: [0xdcd5c7, 0xb8ae9c, 0xd98a36, 0x4df0e6],
      parapet: [0xd4cdbf, 0xe3ddd0, 0x3b4459, 0x4df0e6],
      brazier: [0xd98a36, 0xf5c676, 0xff5a36, 0xffe066, 0x252b3d],
      vault_seal: [0xd896ff, 0x9b5cff, 0xffd866, 0xf5b952, 0x261e3d],
    };
    const colors = palettes[kind];
    const isStone = kind === 'pillar' || kind === 'parapet' || kind === 'vault_seal';

    for (let i = 0; i < count; i++) {
      const idx = this.nextDebrisSlot;
      this.nextDebrisSlot = (this.nextDebrisSlot + 1) % MAX_DEBRIS;

      const useCone = i % 2 === 0;
      const spreadAngle = useCone
        ? Math.atan2(dirZ, dirX) + (this.rand() - 0.5) * 1.15
        : this.rand() * Math.PI * 2;
      const spd = (useCone ? 4.2 + this.rand() * 6.8 : 2.2 + this.rand() * 4.5) * power;

      this.px[idx] = x + (this.rand() - 0.5) * 0.72;
      this.py[idx] = 0.25 + this.rand() * 0.85;
      this.pz[idx] = z + (this.rand() - 0.5) * 0.72;
      this.vx[idx] = Math.cos(spreadAngle) * spd;
      this.vy[idx] = 4.6 + this.rand() * 6.0 * power;
      this.vz[idx] = Math.sin(spreadAngle) * spd;
      this.rx[idx] = this.rand() * 6.28;
      this.ry[idx] = this.rand() * 6.28;
      this.rz[idx] = this.rand() * 6.28;
      this.avx[idx] = (this.rand() - 0.5) * 18;
      this.avz[idx] = (this.rand() - 0.5) * 18;

      const tier = i % 3;
      if (tier === 0) {
        this.sx[idx] = 0.36;
        this.sy[idx] = 0.1;
        this.sz[idx] = 0.14;
      } else if (tier === 1) {
        this.sx[idx] = 0.26;
        this.sy[idx] = 0.22;
        this.sz[idx] = 0.24;
      } else {
        this.sx[idx] = 0.13;
        this.sy[idx] = 0.13;
        this.sz[idx] = 0.13;
      }

      this.bounce[idx] = isStone ? 0.34 : 0.52;
      this.age[idx] = 0;
      this.maxAge[idx] = 1.7 + this.rand() * 0.55;
      this.sleepTime[idx] = 0;
      this.active[idx] = 1;

      const hex = colors[Math.floor(this.rand() * colors.length)]!;
      this.tmpCol.setHex(hex);
      this.baseR[idx] = this.tmpCol.r;
      this.baseG[idx] = this.tmpCol.g;
      this.baseB[idx] = this.tmpCol.b;
      this.debrisMesh.setColorAt(idx, this.tmpCol);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  /** Satisfying voxel gib explosion when an enemy shatters on the terrace */
  spawnEnemyGibs(x: number, y: number, z: number, kind: EnemyKind, dirX: number, dirZ: number): void {
    const palettes: Record<EnemyKind, number[]> = {
      roller: [0x252b3d, 0xd98a36, 0xff3e6c, 0xf5c676],
      prism: [0x37425c, 0xe2ddd2, 0xd98a36, 0xff3e6c],
      sentinel: [0x262d42, 0xdfd8cb, 0xf0b849, 0xffe066],
      sniper: [0x2b2448, 0x453478, 0xb68aff, 0xff2a5f],
      bomber: [0xd63c32, 0xe85a2a, 0xffe066, 0xf5b952],
      boss: [0x22293e, 0xd98a36, 0xff3e6c, 0xffe066, 0x4df0e6],
    };
    const colors = palettes[kind];
    const count = kind === 'boss' ? 42 : kind === 'sentinel' ? 22 : 15;
    for (let i = 0; i < count; i++) {
      const idx = this.nextDebrisSlot;
      this.nextDebrisSlot = (this.nextDebrisSlot + 1) % MAX_DEBRIS;
      const a = Math.atan2(dirZ, dirX) + (this.rand() - 0.5) * 2.2;
      const spd = 3.5 + this.rand() * 7.2;
      this.px[idx] = x + (this.rand() - 0.5) * 0.55;
      this.py[idx] = Math.max(0.25, y + (this.rand() - 0.5) * 0.6);
      this.pz[idx] = z + (this.rand() - 0.5) * 0.55;
      this.vx[idx] = Math.cos(a) * spd;
      this.vy[idx] = 4.5 + this.rand() * 5.8;
      this.vz[idx] = Math.sin(a) * spd;
      this.rx[idx] = this.rand() * 6;
      this.ry[idx] = this.rand() * 6;
      this.rz[idx] = this.rand() * 6;
      this.avx[idx] = (this.rand() - 0.5) * 20;
      this.avz[idx] = (this.rand() - 0.5) * 20;
      const s = 0.16 + this.rand() * 0.18;
      this.sx[idx] = s;
      this.sy[idx] = s;
      this.sz[idx] = s;
      this.bounce[idx] = 0.45;
      this.age[idx] = 0;
      this.maxAge[idx] = 1.85 + this.rand() * 0.5;
      this.sleepTime[idx] = 0;
      this.active[idx] = 1;
      const hex = colors[i % colors.length]!;
      this.tmpCol.setHex(hex);
      this.baseR[idx] = this.tmpCol.r;
      this.baseG[idx] = this.tmpCol.g;
      this.baseB[idx] = this.tmpCol.b;
      this.debrisMesh.setColorAt(idx, this.tmpCol);
    }
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
  }

  /** Pooled 24-segment Dynamically Sweeping Crescent Slash Ribbon (0 runtime allocations!) */
  spawnSweepingSlash(x: number, z: number, angle: number, heavy: boolean, range: number): void {
    const halfArc = ((heavy ? 82 : 74) * Math.PI) / 180;
    const activateSlot = (colorHex: number, opacity: number, y: number, tilt: number): void => {
      const slot = this.slashPool[this.nextSlashCursor]!;
      this.nextSlashCursor = (this.nextSlashCursor + 1) % SLASH_POOL_SIZE;
      this.tmpCol.setHex(colorHex);
      slot.baseR = this.tmpCol.r;
      slot.baseG = this.tmpCol.g;
      slot.baseB = this.tmpCol.b;
      slot.baseOpacity = opacity;
      slot.range = range;
      slot.halfArc = halfArc;
      slot.age = 0;
      slot.maxAge = heavy ? 0.26 : 0.21;
      slot.active = true;
      slot.mesh.position.set(x, y, z);
      slot.mesh.rotation.set(tilt, -angle, 0);
      slot.mesh.visible = true;
      this.updateSlashRibbon(slot);
    };

    activateSlot(heavy ? 0xffe066 : 0x4df0e6, 0.92, 0.78, 0);
    if (heavy) {
      activateSlot(0x4df0e6, 0.75, 0.92, 0.22);
      this.spawnShockRing(x, 0.2, z, 0xffe066, range * 1.15, 0.3);
    }
  }

  private updateSlashRibbon(s: SlashRibbonSlot): void {
    const t = Math.min(1, s.age / s.maxAge);
    const headProg = 1 - Math.pow(1 - Math.min(1, t / 0.34), 4);
    const tailProg = t < 0.2 ? 0 : Math.pow((t - 0.2) / 0.8, 2.2);
    const aStart = -s.halfArc + tailProg * (s.halfArc * 2.08);
    const aEnd = -s.halfArc + headProg * (s.halfArc * 2.12);

    const arr = s.posAttr.array as Float32Array;
    const col = s.colAttr.array as Float32Array;
    const vertPerLayer = (SLASH_SEGS + 1) * 2;
    const layer2Offset = vertPerLayer * 3;
    const bodyFade = (1 - t) * s.baseOpacity;
    const razorFade = Math.max(0, 1 - t * 1.15);

    for (let i = 0; i <= SLASH_SEGS; i++) {
      const f = i / SLASH_SEGS;
      const a = aStart + (aEnd - aStart) * f;
      const widthFrac = Math.sin(f * Math.PI) * (0.28 + 0.32 * f);
      const outerR = s.range * (0.94 + 0.08 * f);
      const innerR = outerR * (1 - widthFrac);
      const razorR = outerR * (1 - widthFrac * 0.28);

      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const idx = i * 6;
      arr[idx] = ca * innerR;
      arr[idx + 1] = 0;
      arr[idx + 2] = sa * innerR;
      arr[idx + 3] = ca * outerR;
      arr[idx + 4] = 0;
      arr[idx + 5] = sa * outerR;

      col[idx] = s.baseR * bodyFade * 0.55;
      col[idx + 1] = s.baseG * bodyFade * 0.55;
      col[idx + 2] = s.baseB * bodyFade * 0.55;
      col[idx + 3] = s.baseR * bodyFade;
      col[idx + 4] = s.baseG * bodyFade;
      col[idx + 5] = s.baseB * bodyFade;

      const rIdx = layer2Offset + idx;
      arr[rIdx] = ca * razorR;
      arr[rIdx + 1] = 0.03;
      arr[rIdx + 2] = sa * razorR;
      arr[rIdx + 3] = ca * outerR;
      arr[rIdx + 4] = 0.03;
      arr[rIdx + 5] = sa * outerR;

      col[rIdx] = razorFade;
      col[rIdx + 1] = razorFade;
      col[rIdx + 2] = razorFade;
      col[rIdx + 3] = razorFade;
      col[rIdx + 4] = razorFade;
      col[rIdx + 5] = razorFade;
    }
    s.posAttr.needsUpdate = true;
    s.colAttr.needsUpdate = true;
  }

  spawnAfterimage(x: number, y: number, z: number, facingAngle: number): void {
    const slot = this.afterimageSlots[this.nextAfterimageCursor]!;
    this.nextAfterimageCursor = (this.nextAfterimageCursor + 1) % MAX_AFTERIMAGES;
    slot.active = true;
    slot.x = x;
    slot.y = y + 0.72;
    slot.z = z;
    slot.rotY = facingAngle;
    slot.age = 0;
    slot.maxAge = 0.16;
  }

  spawnChargeSuckParticle(targetX: number, targetY: number, targetZ: number): void {
    const a = this.rand() * Math.PI * 2;
    const rad = 1.9 + this.rand() * 0.9;
    const gq = this.allocGlowQuad();
    this.tmpCol.setHex(this.rand() > 0.4 ? 0x4df0e6 : 0xffe066);
    gq.active = true;
    gq.mode = 'suck';
    gq.sx = targetX + Math.cos(a) * rad;
    gq.sy = targetY + 0.4 + this.rand() * 1.1;
    gq.sz = targetZ + Math.sin(a) * rad;
    gq.x = gq.sx;
    gq.y = gq.sy;
    gq.z = gq.sz;
    gq.r = this.tmpCol.r;
    gq.g = this.tmpCol.g;
    gq.b = this.tmpCol.b;
    gq.baseScale = 0.45;
    gq.age = 0;
    gq.duration = 0.22;
  }

  spawnShockRing(
    x: number,
    y: number,
    z: number,
    color: number,
    endScale: number,
    maxAge: number,
    verticalDir?: { x: number; z: number },
  ): void {
    const slot = this.ringSlots[this.nextRingCursor]!;
    this.nextRingCursor = (this.nextRingCursor + 1) % MAX_RINGS;
    this.tmpCol.setHex(color);
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.rotX = verticalDir ? Math.PI * 0.5 : 0;
    slot.rotY = verticalDir ? Math.atan2(verticalDir.x, verticalDir.z) : 0;
    slot.r = this.tmpCol.r;
    slot.g = this.tmpCol.g;
    slot.b = this.tmpCol.b;
    slot.endScale = endScale;
    slot.age = 0;
    slot.maxAge = maxAge;
  }

  spawnParryStarburst(x: number, y: number, z: number, color = 0xffe066): void {
    const sb = this.allocStarburst();
    sb.active = true;
    sb.x = x;
    sb.y = y;
    sb.z = z;
    sb.rotY = this.rand() * Math.PI;
    sb.r = 1;
    sb.g = 1;
    sb.b = 1;
    sb.startScale = 0.95;
    sb.endScale = 1.55;
    sb.age = 0;
    sb.maxAge = 0.24;

    const gq = this.allocGlowQuad();
    this.tmpCol.setHex(color);
    gq.active = true;
    gq.mode = 'static';
    gq.x = x;
    gq.y = y;
    gq.z = z;
    gq.r = this.tmpCol.r;
    gq.g = this.tmpCol.g;
    gq.b = this.tmpCol.b;
    gq.baseScale = 2.8;
    gq.age = 0;
    gq.duration = 0.24;

    this.spawnShockRing(x, 0.22, z, color, 4.2, 0.26);
    this.spawnShockRing(x, 0.26, z, 0xffffff, 3.0, 0.2);
  }

  /** Zero-GC cone-directed stretched impact sparks */
  spawnDirectionalSparks(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    colorHex: number,
    count: number,
    coneSpread = 0.72,
  ): void {
    const baseAngle = Math.atan2(dirZ, dirX);
    this.tmpCol.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const idx = this.nextSparkSlot;
      this.nextSparkSlot = (this.nextSparkSlot + 1) % MAX_SPARKS;
      const a = baseAngle + (this.rand() - 0.5) * coneSpread * 2;
      const spd = 7.5 + this.rand() * 9.5;
      this.spX[idx] = x;
      this.spY[idx] = y;
      this.spZ[idx] = z;
      this.spVx[idx] = Math.cos(a) * spd;
      this.spVy[idx] = 2.2 + this.rand() * 5.2;
      this.spVz[idx] = Math.sin(a) * spd;
      this.spGrav[idx] = 16;
      this.spLenMul[idx] = 1.15;
      this.spAge[idx] = 0;
      this.spMaxAge[idx] = 0.16 + this.rand() * 0.14;
      this.spActive[idx] = 1;
      this.sparkMesh.setColorAt(idx, this.tmpCol);
    }
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  /** Zero-GC horizontal wind / suction streamline streak (shares sparkMesh -> 0 extra Draw Calls!) */
  spawnWindStream(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    colorHex: number,
    duration = 0.34,
    lenMul = 2.6,
  ): void {
    const idx = this.nextSparkSlot;
    this.nextSparkSlot = (this.nextSparkSlot + 1) % MAX_SPARKS;
    this.tmpCol.setHex(colorHex);
    this.spX[idx] = x;
    this.spY[idx] = y;
    this.spZ[idx] = z;
    this.spVx[idx] = vx;
    this.spVy[idx] = 0;
    this.spVz[idx] = vz;
    this.spGrav[idx] = 0;
    this.spLenMul[idx] = lenMul;
    this.spAge[idx] = 0;
    this.spMaxAge[idx] = duration;
    this.spActive[idx] = 1;
    this.sparkMesh.setColorAt(idx, this.tmpCol);
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
  }

  spawnAbyssFirework(
    x: number,
    y: number,
    z: number,
    playerX: number,
    playerZ: number,
    onOrbArrive?: () => void,
  ): void {
    const fwColors = [0x4df0e6, 0xffe066, 0xff3e6c, 0x7b61ff];
    for (let c = 0; c < fwColors.length; c++) {
      this.spawnDirectionalSparks(x, Math.max(-4.5, y), z, Math.cos(c * 1.57), Math.sin(c * 1.57), fwColors[c]!, 6, 3.14);
    }

    for (let i = 0; i < 6; i++) {
      const gq = this.allocGlowQuad();
      this.tmpCol.setHex(i % 2 === 0 ? 0xf5c676 : 0x4df0e6);
      const sy = Math.max(-3.2, y);
      gq.active = true;
      gq.mode = 'homing_orb';
      gq.sx = x;
      gq.sy = sy;
      gq.sz = z;
      gq.x = x;
      gq.y = sy;
      gq.z = z;
      gq.cx = (x + playerX) * 0.5 + (this.rand() - 0.5) * 4.5;
      gq.cy = 4.8 + this.rand() * 2.5;
      gq.cz = (z + playerZ) * 0.5 + (this.rand() - 0.5) * 4.5;
      gq.r = this.tmpCol.r;
      gq.g = this.tmpCol.g;
      gq.b = this.tmpCol.b;
      gq.baseScale = 0.95;
      gq.age = -i * 0.045;
      gq.duration = 0.56 + i * 0.04;
      gq.onArrive = i === 0 ? onOrbArrive : undefined;
    }
  }

  update(dt: number, playerX: number, playerZ: number): void {
    // 1. Debris pool
    let colorDirty = false;
    let anyDebris = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      if (!this.active[i]) continue;
      this.age[i]! += dt;
      const life = this.age[i]!;
      const maxL = this.maxAge[i]!;
      if (life >= maxL || this.py[i]! < -14) {
        this.active[i] = 0;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
        this.debrisMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      anyDebris = true;

      if (this.sleepTime[i]! <= 0) {
        this.vy[i]! -= 23.0 * dt;
        this.px[i]! += this.vx[i]! * dt;
        this.py[i]! += this.vy[i]! * dt;
        this.pz[i]! += this.vz[i]! * dt;
        this.rx[i]! += this.avx[i]! * dt;
        this.rz[i]! += this.avz[i]! * dt;

        const onIsland = getArchipelagoSDF(this.map, this.px[i]!, this.pz[i]!, this.unlockedStage) > -0.1;
        const floorY = this.sy[i]! * 0.5;
        if (onIsland && this.py[i]! <= floorY && this.vy[i]! < 0) {
          this.py[i] = floorY;
          this.vy[i] = -this.vy[i]! * this.bounce[i]!;
          this.vx[i]! *= 0.72;
          this.vz[i]! *= 0.72;
          this.avx[i]! *= 0.65;
          this.avz[i]! *= 0.65;
          if (Math.abs(this.vy[i]!) < 0.85 && Math.hypot(this.vx[i]!, this.vz[i]!) < 0.7) {
            this.vy[i] = 0;
            this.vx[i] = 0;
            this.vz[i] = 0;
            this.sleepTime[i] = 0.001;
          }
        }
      } else {
        const prevSleep = this.sleepTime[i]!;
        this.sleepTime[i] = prevSleep + dt;
        if (prevSleep < 0.35) {
          const t = Math.min(1, this.sleepTime[i]! / 0.32);
          const muted = (this.baseR[i]! + this.baseG[i]! + this.baseB[i]!) * 0.25;
          this.tmpCol.setRGB(
            this.baseR[i]! * (1 - t * 0.48) + muted * t * 0.35,
            this.baseG[i]! * (1 - t * 0.48) + muted * t * 0.35,
            this.baseB[i]! * (1 - t * 0.48) + muted * t * 0.38,
          );
          this.debrisMesh.setColorAt(i, this.tmpCol);
          colorDirty = true;
        }
      }

      let fadeScale = 1;
      const remain = maxL - life;
      if (remain < 0.45) fadeScale = Math.max(0, remain / 0.45);

      this.dummy.position.set(this.px[i]!, this.py[i]!, this.pz[i]!);
      this.dummy.rotation.set(this.rx[i]!, this.ry[i]!, this.rz[i]!);
      this.dummy.scale.set(this.sx[i]! * fadeScale, this.sy[i]! * fadeScale, this.sz[i]! * fadeScale);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.visible = anyDebris;
    if (anyDebris) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (colorDirty && this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    }

    // 2. Stretched directional sparks & wind streamlines
    let anySpark = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (!this.spActive[i]) continue;
      this.spAge[i]! += dt;
      if (this.spAge[i]! >= this.spMaxAge[i]!) {
        this.spActive[i] = 0;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        this.sparkMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      anySpark = true;
      this.spVy[i]! -= this.spGrav[i]! * dt;
      this.spX[i]! += this.spVx[i]! * dt;
      this.spY[i]! += this.spVy[i]! * dt;
      this.spZ[i]! += this.spVz[i]! * dt;
      const t = this.spAge[i]! / this.spMaxAge[i]!;
      const lenScale = (1 - t) * this.spLenMul[i]!;
      this.dummy.position.set(this.spX[i]!, this.spY[i]!, this.spZ[i]!);
      this.dummy.rotation.set(0, Math.atan2(this.spVx[i]!, this.spVz[i]!), 0);
      this.dummy.scale.set(1 - t * 0.5, 1 - t * 0.5, lenScale);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.visible = anySpark;
    if (anySpark) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 3. Sweeping crescent slashes (pooled)
    for (let i = 0; i < this.slashPool.length; i++) {
      const s = this.slashPool[i]!;
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      this.updateSlashRibbon(s);
    }

    // 4. Batched Shock Rings (compacted into 1 Draw Call!)
    let ringCnt = 0;
    for (let i = 0; i < MAX_RINGS; i++) {
      const r = this.ringSlots[i]!;
      if (!r.active) continue;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        continue;
      }
      const t = r.age / r.maxAge;
      const ease = 1 - Math.pow(1 - t, 3);
      const sc = 0.3 + ease * r.endScale;
      const intensity = (1 - t) * 0.85;
      this.dummy.position.set(r.x, r.y, r.z);
      this.dummy.rotation.set(r.rotX, r.rotY, 0);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.ringInst.setMatrixAt(ringCnt, this.dummy.matrix);
      this.ringInst.setColorAt(ringCnt, this.tmpCol.setRGB(r.r * intensity, r.g * intensity, r.b * intensity));
      ringCnt++;
    }
    this.ringInst.count = ringCnt;
    this.ringInst.visible = ringCnt > 0;
    if (ringCnt > 0) {
      this.ringInst.instanceMatrix.needsUpdate = true;
      if (this.ringInst.instanceColor) this.ringInst.instanceColor.needsUpdate = true;
    }

    // 5. Batched 3D Starbursts & Muzzle Cores (compacted into 1 Draw Call!)
    let starCnt = 0;
    for (let i = 0; i < MAX_STARBURSTS; i++) {
      const sb = this.starburstSlots[i]!;
      if (!sb.active) continue;
      sb.age += dt;
      if (sb.age >= sb.maxAge) {
        sb.active = false;
        continue;
      }
      const t = sb.age / sb.maxAge;
      const sc = sb.startScale + (sb.endScale - sb.startScale) * t;
      const intensity = Math.pow(1 - t, 1.5);
      this.dummy.position.set(sb.x, sb.y, sb.z);
      this.dummy.rotation.set(0, sb.rotY, 0);
      this.dummy.scale.setScalar(sc);
      this.dummy.updateMatrix();
      this.starburstInst.setMatrixAt(starCnt, this.dummy.matrix);
      this.starburstInst.setColorAt(starCnt, this.tmpCol.setRGB(sb.r * intensity, sb.g * intensity, sb.b * intensity));
      starCnt++;
    }
    this.starburstInst.count = starCnt;
    this.starburstInst.visible = starCnt > 0;
    if (starCnt > 0) {
      this.starburstInst.instanceMatrix.needsUpdate = true;
      if (this.starburstInst.instanceColor) this.starburstInst.instanceColor.needsUpdate = true;
    }

    // 6. Batched Soft Glow Halos, Stardust Homing Orbs & Charge Particles (1 Draw Call!)
    let glowCnt = 0;
    for (let i = 0; i < MAX_GLOW_QUADS; i++) {
      const gq = this.glowQuadSlots[i]!;
      if (!gq.active) continue;
      gq.age += dt;
      if (gq.age < 0) continue;
      if (gq.age >= gq.duration) {
        gq.onArrive?.();
        gq.onArrive = undefined;
        gq.active = false;
        continue;
      }
      const t = gq.age / gq.duration;
      let sc = gq.baseScale;
      let intensity = 1 - t;
      if (gq.mode === 'homing_orb') {
        const u = 1 - t;
        gq.x = u * u * gq.sx + 2 * u * t * gq.cx + t * t * playerX;
        gq.y = u * u * gq.sy + 2 * u * t * gq.cy + t * t * 1.1;
        gq.z = u * u * gq.sz + 2 * u * t * gq.cz + t * t * playerZ;
        sc = gq.baseScale * (1 - t * 0.4);
        intensity = 0.96;
      } else if (gq.mode === 'suck') {
        const k = t * t;
        gq.x = gq.sx + (playerX - gq.sx) * k;
        gq.y = gq.sy + (0.85 - gq.sy) * k;
        gq.z = gq.sz + (playerZ - gq.sz) * k;
        sc = gq.baseScale * (1 - k * 0.7);
        intensity = 0.9;
      } else {
        sc = gq.baseScale * (1 + t * 0.35);
        intensity = Math.pow(1 - t, 1.45);
      }
      this.dummy.position.set(gq.x, gq.y, gq.z);
      this.dummy.rotation.set(-0.68, 0, 0);
      this.dummy.scale.set(sc, sc, 1);
      this.dummy.updateMatrix();
      this.glowQuadInst.setMatrixAt(glowCnt, this.dummy.matrix);
      this.glowQuadInst.setColorAt(glowCnt, this.tmpCol.setRGB(gq.r * intensity, gq.g * intensity, gq.b * intensity));
      glowCnt++;
    }
    this.glowQuadInst.count = glowCnt;
    this.glowQuadInst.visible = glowCnt > 0;
    if (glowCnt > 0) {
      this.glowQuadInst.instanceMatrix.needsUpdate = true;
      if (this.glowQuadInst.instanceColor) this.glowQuadInst.instanceColor.needsUpdate = true;
    }

    // 7. Fold Dash Afterimages directly into sparkMesh tail slots (0 extra Draw Calls!)
    for (let i = 0; i < MAX_AFTERIMAGES; i++) {
      const a = this.afterimageSlots[i]!;
      const slotIdx = MAX_SPARKS + i;
      if (!a.active) {
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(slotIdx, this.dummy.matrix);
        continue;
      }
      a.age += dt;
      if (a.age >= a.maxAge) {
        a.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(slotIdx, this.dummy.matrix);
        this.sparkMesh.instanceMatrix.needsUpdate = true;
        continue;
      }
      anySpark = true;
      const t = a.age / a.maxAge;
      const intensity = (1 - t) * 0.48;
      const sc = 1 - t * 0.16;
      this.dummy.position.set(a.x, a.y, a.z);
      this.dummy.rotation.set(0, a.rotY, 0);
      this.dummy.scale.set((0.68 / 0.065) * sc, (1.35 / 0.065) * sc, (0.52 / 0.44) * sc);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(slotIdx, this.dummy.matrix);
      this.sparkMesh.setColorAt(
        slotIdx,
        this.tmpCol.setRGB(0.3 * intensity, 0.94 * intensity, 0.9 * intensity),
      );
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
    this.afterimageInst.visible = false;
    this.sparkMesh.visible = anySpark;
    if (anySpark) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 8. Unified Beam & Lightning LineSegments (append transient segments right after live sniper lasers!)
    const posArr = this.beamPosAttr.array as Float32Array;
    const colArr = this.beamColAttr.array as Float32Array;
    let totalSegs = this.liveSniperSegCount;
    for (let i = 0; i < MAX_TRANSIENT_SEGS; i++) {
      const seg = this.transientSegs[i]!;
      if (!seg.active) continue;
      seg.age += dt;
      if (seg.age >= seg.maxAge) {
        seg.active = false;
        continue;
      }
      if (totalSegs >= MAX_TOTAL_LINE_SEGS) continue;
      const fade = 1 - seg.age / seg.maxAge;
      const base = totalSegs * 6;
      posArr[base] = seg.x1;
      posArr[base + 1] = seg.y1;
      posArr[base + 2] = seg.z1;
      posArr[base + 3] = seg.x2;
      posArr[base + 4] = seg.y2;
      posArr[base + 5] = seg.z2;
      colArr[base] = seg.r * fade;
      colArr[base + 1] = seg.g * fade;
      colArr[base + 2] = seg.b * fade;
      colArr[base + 3] = seg.r * fade;
      colArr[base + 4] = seg.g * fade;
      colArr[base + 5] = seg.b * fade;
      totalSegs++;
    }
    this.beamGeo.setDrawRange(0, totalSegs * 2);
    this.beamSegments.visible = totalSegs > 0;
    if (totalSegs > 0) {
      this.beamPosAttr.needsUpdate = true;
      this.beamColAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.resetTransient();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as MeshLambertMaterial).dispose();
    this.debrisMesh.dispose();

    this.sparkMesh.geometry.dispose();
    (this.sparkMesh.material as MeshBasicMaterial).dispose();
    this.sparkMesh.dispose();

    this.ringInst.geometry.dispose();
    (this.ringInst.material as MeshBasicMaterial).dispose();
    this.ringInst.dispose();

    this.starburstInst.geometry.dispose();
    (this.starburstInst.material as MeshBasicMaterial).dispose();
    this.starburstInst.dispose();

    this.glowQuadInst.geometry.dispose();
    (this.glowQuadInst.material as MeshBasicMaterial).dispose();
    this.glowQuadInst.dispose();

    this.afterimageInst.geometry.dispose();
    (this.afterimageInst.material as MeshBasicMaterial).dispose();
    this.afterimageInst.dispose();

    this.beamGeo.dispose();
    this.beamMat.dispose();

    for (let i = 0; i < this.slashPool.length; i++) {
      const s = this.slashPool[i]!;
      s.geo.dispose();
      (s.mesh.material as MeshBasicMaterial).dispose();
    }

    this.bhCoreGeo.dispose();
    this.bhOuterRingGeo.dispose();
    this.bhInnerRingGeo.dispose();
    this.bhCoreMat.dispose();
    this.bhOuterMat.dispose();
    this.bhInnerMat.dispose();

    this.bossSlamOuter.geometry.dispose();
    this.bossSlamOuterMat.dispose();
    this.bossSlamFill.geometry.dispose();
    this.bossSlamFillMat.dispose();

    this.bossConeGeo.dispose();
    this.bossConeMat.dispose();
  }
}
