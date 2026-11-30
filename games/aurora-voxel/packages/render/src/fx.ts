import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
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
const MAX_SPARKS = 140;

interface DynamicSlashFx {
  mesh: Mesh;
  geo: BufferGeometry;
  innerMesh: Mesh;
  innerGeo: BufferGeometry;
  range: number;
  halfArc: number;
  age: number;
  maxAge: number;
}

interface RingFx {
  mesh: Mesh;
  age: number;
  maxAge: number;
  endScale: number;
}

interface FlashFx {
  group: Group;
  mats: Array<MeshBasicMaterial | SpriteMaterial>;
  age: number;
  maxAge: number;
}

interface LightningArcFx {
  line: Line;
  geo: BufferGeometry;
  mat: LineBasicMaterial;
  age: number;
  maxAge: number;
}

interface BlackHoleVisual {
  group: Group;
  ringOuter: Mesh;
  ringInner: Mesh;
  core: Mesh;
}

interface AfterimageFx {
  mesh: Mesh;
  age: number;
  maxAge: number;
}

interface ChargeParticle {
  mesh: Mesh;
  sx: number;
  sy: number;
  sz: number;
  age: number;
  duration: number;
}

interface StardustOrb {
  mesh: Sprite;
  sx: number;
  sy: number;
  sz: number;
  cx: number;
  cy: number;
  cz: number;
  age: number;
  duration: number;
  onArrive?: () => void;
}

export class FxSystem {
  readonly group = new Group();
  private map: ArchipelagoMap;
  private unlockedStage = 1;
  private readonly glowTex: Texture;

  // 1. Zero-GC 380-instance Non-Uniform Voxel Debris & Shell Casing Pool (1 Draw Call!)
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

  // 2. Zero-GC 140-instance Directional Stretched Spark Pool (1 Draw Call!)
  private readonly sparkMesh: InstancedMesh;
  private readonly spX = new Float32Array(MAX_SPARKS);
  private readonly spY = new Float32Array(MAX_SPARKS);
  private readonly spZ = new Float32Array(MAX_SPARKS);
  private readonly spVx = new Float32Array(MAX_SPARKS);
  private readonly spVy = new Float32Array(MAX_SPARKS);
  private readonly spVz = new Float32Array(MAX_SPARKS);
  private readonly spAge = new Float32Array(MAX_SPARKS);
  private readonly spMaxAge = new Float32Array(MAX_SPARKS);
  private readonly spActive = new Uint8Array(MAX_SPARKS);
  private nextSparkSlot = 0;

  private readonly slashes: DynamicSlashFx[] = [];
  private readonly rings: RingFx[] = [];
  private readonly flashes: FlashFx[] = [];
  private readonly afterimages: AfterimageFx[] = [];
  private readonly chargeParticles: ChargeParticle[] = [];
  private readonly stardustOrbs: StardustOrb[] = [];
  private readonly lightningArcs: LightningArcFx[] = [];
  private readonly blackHolePool: BlackHoleVisual[] = [];
  private readonly sniperLaserPool: Array<{ line: Line; posAttr: BufferAttribute; mat: LineBasicMaterial }> = [];

  private readonly bossSlamGroup = new Group();
  private readonly bossSlamOuter: Mesh;
  private readonly bossSlamFill: Mesh;
  private readonly bossSlamFillMat: MeshBasicMaterial;
  private readonly bossSlamOuterMat: MeshBasicMaterial;

  private readonly dummy = new Object3D();
  private readonly tmpCol = new Color();
  private readonly afterimageGeo = new BoxGeometry(0.68, 1.35, 0.52);
  private readonly chargeDotGeo = new BoxGeometry(0.14, 0.14, 0.14);
  // Shared zero-leak geometries for muzzle flashes, starbursts, black holes & slam rings
  private readonly flashFinGeo = new PlaneGeometry(0.45, 0.95);
  private readonly flashCoreGeo = new SphereGeometry(0.2, 8, 8);
  private readonly starArm1Geo = new PlaneGeometry(3.0, 0.26);
  private readonly starArm2Geo = new PlaneGeometry(0.26, 3.0);
  private readonly starCoreGeo = new SphereGeometry(0.36, 10, 10);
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
  private randState = 987654321;

  constructor(map: ArchipelagoMap, glowTex: Texture) {
    this.map = map;
    this.glowTex = glowTex;
    this.group.name = 'celestial-fx';

    // Pre-allocate 6 pooled Sniper Crimson Laser Sightlines (zero GC!)
    for (let i = 0; i < 6; i++) {
      const geo = new BufferGeometry();
      const posAttr = new BufferAttribute(new Float32Array(6), 3);
      posAttr.setUsage(DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      const mat = new LineBasicMaterial({
        color: 0xff2a5f,
        transparent: true,
        opacity: 0.9,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const line = new Line(geo, mat);
      line.visible = false;
      this.group.add(line);
      this.sniperLaserPool.push({ line, posAttr, mat });
    }

    // Boss 5.6m Ground Slam Danger Ring (100% readable expanding crimson telegraph!)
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
    this.bossSlamFill = new Mesh(new CircleGeometry(1.0, 36).rotateX(-Math.PI / 2), this.bossSlamFillMat);
    this.bossSlamGroup.add(this.bossSlamOuter, this.bossSlamFill);
    this.bossSlamGroup.visible = false;
    this.group.add(this.bossSlamGroup);

    // Pre-allocate 3 pooled black hole visuals (zero runtime allocations!)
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

    const debrisGeo = new BoxGeometry(1, 1, 1);
    const debrisMat = new MeshLambertMaterial({ color: 0xffffff });
    this.debrisMesh = new InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
      this.debrisMesh.setColorAt(i, this.tmpCol.setHex(0xffffff));
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    this.group.add(this.debrisMesh);

    const sparkGeo = new BoxGeometry(0.065, 0.065, 0.44);
    const sparkMat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkMesh.frustumCulled = false;
    this.sparkMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
      this.sparkMesh.setColorAt(i, this.tmpCol.setHex(0xffffff));
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    this.group.add(this.sparkMesh);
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

  /** Pooled crimson laser sightlines for every aiming Sniper (turns bright white-red on final lock!) */
  syncSniperLasers(enemies: readonly EnemyState[], time: number): void {
    let slot = 0;
    for (let i = 0; i < enemies.length && slot < this.sniperLaserPool.length; i++) {
      const e = enemies[i]!;
      if (!e.alive || e.falling || e.kind !== 'sniper' || e.telegraphTimer <= 0) continue;
      const item = this.sniperLaserPool[slot++]!;
      const arr = item.posAttr.array as Float32Array;
      arr[0] = e.x + e.sniperAimX * 0.6;
      arr[1] = 1.15;
      arr[2] = e.z + e.sniperAimZ * 0.6;
      arr[3] = e.x + e.sniperAimX * 26;
      arr[4] = 1.05;
      arr[5] = e.z + e.sniperAimZ * 26;
      item.posAttr.needsUpdate = true;
      item.mat.color.setHex(e.sniperLocked && Math.sin(time * 55) > 0 ? 0xffffff : 0xff2a5f);
      item.mat.opacity = e.sniperLocked ? 1.0 : 0.72;
      item.line.visible = true;
    }
    for (let i = slot; i < this.sniperLaserPool.length; i++) {
      this.sniperLaserPool[i]!.line.visible = false;
    }
  }

  resetTransient(): void {
    this.active.fill(0);
    this.spActive.fill(0);
    for (let i = 0; i < MAX_DEBRIS; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.debrisMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    for (const s of this.slashes) {
      this.group.remove(s.mesh, s.innerMesh);
      s.geo.dispose();
      s.innerGeo.dispose();
      (s.mesh.material as MeshBasicMaterial).dispose();
      (s.innerMesh.material as MeshBasicMaterial).dispose();
    }
    this.slashes.length = 0;

    for (const r of this.rings) {
      this.group.remove(r.mesh);
      r.mesh.geometry.dispose();
      (r.mesh.material as MeshBasicMaterial).dispose();
    }
    this.rings.length = 0;

    for (const f of this.flashes) {
      this.group.remove(f.group);
      for (const m of f.mats) m.dispose();
    }
    this.flashes.length = 0;

    for (const a of this.afterimages) {
      this.group.remove(a.mesh);
      (a.mesh.material as MeshBasicMaterial).dispose();
    }
    this.afterimages.length = 0;

    for (const cp of this.chargeParticles) {
      this.group.remove(cp.mesh);
      (cp.mesh.material as MeshBasicMaterial).dispose();
    }
    this.chargeParticles.length = 0;

    for (const orb of this.stardustOrbs) {
      this.group.remove(orb.mesh);
      (orb.mesh.material as SpriteMaterial).dispose();
    }
    this.stardustOrbs.length = 0;

    for (const l of this.lightningArcs) {
      this.group.remove(l.line);
      l.geo.dispose();
      l.mat.dispose();
    }
    this.lightningArcs.length = 0;

    for (const bh of this.blackHolePool) bh.group.visible = false;
    this.bossSlamGroup.visible = false;
  }

  /** Jagged cyan-white 3D electric chain lightning bolt */
  spawnLightningArc(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const segs = 7;
    const pts = new Float32Array((segs + 1) * 3);
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz) || 1;
    const perpX = -dz / len;
    const perpZ = dx / len;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const jitter = i === 0 || i === segs ? 0 : (this.rand() - 0.5) * 0.75;
      const arcLift = Math.sin(t * Math.PI) * 0.45 + (i === 0 || i === segs ? 0 : (this.rand() - 0.5) * 0.3);
      pts[i * 3] = x1 + dx * t + perpX * jitter;
      pts[i * 3 + 1] = y1 + (y2 - y1) * t + arcLift;
      pts[i * 3 + 2] = z1 + dz * t + perpZ * jitter;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pts, 3));
    const mat = new LineBasicMaterial({
      color: 0x7affff,
      transparent: true,
      opacity: 1.0,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const line = new Line(geo, mat);
    this.group.add(line);
    this.lightningArcs.push({ line, geo, mat, age: 0, maxAge: 0.16 });
  }

  /** Crisp straight cyan-white laser rail tracer for Railgun */
  spawnRailBeam(x1: number, y1: number, z1: number, x2: number, y2: number, z2: number): void {
    const pts = new Float32Array([x1, y1, z1, x2, y2, z2]);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pts, 3));
    const mat = new LineBasicMaterial({
      color: 0x9ffffc,
      transparent: true,
      opacity: 0.96,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const line = new Line(geo, mat);
    this.group.add(line);
    this.lightningArcs.push({ line, geo, mat, age: 0, maxAge: 0.14 });
    this.spawnShockRing(x2, y2 * 0.25, z2, 0x4df0e6, 1.4, 0.16);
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
      // Outer accretion disk contracts slightly right before collapse!
      const outerScale = bh.radius * (0.94 - lifeRatio * 0.18) * pulse;
      vis.ringOuter.scale.set(outerScale, 1, outerScale);
      vis.ringOuter.rotation.y = time * 4.5;
      const innerScale = bh.radius * 0.55 * (1 - lifeRatio * 0.35);
      vis.ringInner.scale.set(innerScale, 1, innerScale);
      vis.ringInner.rotation.y = -time * 7.5;
      vis.core.scale.setScalar(0.85 + lifeRatio * 0.65);
    }
  }

  /** Sync Boss 5.6m Ground Slam expanding red danger telegraph ring */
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

  /** 42ms bright directional muzzle flash + warm copper shell casing ejection (zero geometry leak!) */
  spawnMuzzleFlash(x: number, y: number, z: number, dirX: number, dirZ: number, overcharge: boolean): void {
    const g = new Group();
    g.position.set(x, y, z);
    g.rotation.y = Math.atan2(dirX, dirZ);
    const color = overcharge ? 0xffe066 : 0x4df0e6;
    const mat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    });
    const fin1 = new Mesh(this.flashFinGeo, mat);
    fin1.rotation.x = Math.PI / 2;
    fin1.position.z = 0.28;
    const core = new Mesh(this.flashCoreGeo, mat);
    core.scale.setScalar(overcharge ? 1.2 : 0.85);
    const spMat = new SpriteMaterial({
      map: this.glowTex,
      color,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const sp = new Sprite(spMat);
    sp.scale.set(overcharge ? 2.1 : 1.45, overcharge ? 2.1 : 1.45, 1);
    g.add(fin1, core, sp);
    this.group.add(g);
    this.flashes.push({ group: g, mats: [mat, spMat], age: 0, maxAge: overcharge ? 0.065 : 0.045 });

    // Eject warm golden brass shell casing to the right side of the pistol!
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

  /** Non-uniform 3-tier ceramic shards, travertine blocks & fine rubble! */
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
    };
    const colors = palettes[kind];
    const isStone = kind === 'pillar' || kind === 'parapet';

    for (let i = 0; i < count; i++) {
      const idx = this.nextDebrisSlot;
      this.nextDebrisSlot = (this.nextDebrisSlot + 1) % MAX_DEBRIS;

      // 55% directional cone blast + 45% radial pop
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

      // 3-tier non-uniform shapes (slender porcelain splinters, chunky stone blocks, tiny grit)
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

  /** Satisfying voxel gib explosion when an enemy shatters on the terrace! */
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

  /** True 24-segment Dynamically Sweeping Dual-Layer Crescent Slash Ribbon! */
  spawnSweepingSlash(x: number, z: number, angle: number, heavy: boolean, range: number): void {
    const halfArc = ((heavy ? 82 : 74) * Math.PI) / 180;
    const makeRibbon = (color: number, opacity: number, y: number, tilt: number): DynamicSlashFx => {
      const segs = 24;
      const geo = new BufferGeometry();
      const verts = new Float32Array((segs + 1) * 2 * 3);
      const indices: number[] = [];
      for (let i = 0; i < segs; i++) {
        const a = i * 2;
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      geo.setAttribute('position', new BufferAttribute(verts, 3));
      geo.setIndex(indices);
      const mat = new MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.rotation.set(tilt, -angle, 0);
      this.group.add(mesh);

      // White-hot leading razor edge
      const innerGeo = new BufferGeometry();
      innerGeo.setAttribute('position', new BufferAttribute(new Float32Array((segs + 1) * 2 * 3), 3));
      innerGeo.setIndex(indices);
      const innerMat = new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const innerMesh = new Mesh(innerGeo, innerMat);
      innerMesh.position.set(x, y + 0.03, z);
      innerMesh.rotation.set(tilt, -angle, 0);
      this.group.add(innerMesh);

      return { mesh, geo, innerMesh, innerGeo, range, halfArc, age: 0, maxAge: heavy ? 0.26 : 0.21 };
    };

    this.slashes.push(makeRibbon(heavy ? 0xffe066 : 0x4df0e6, 0.92, 0.78, 0));
    if (heavy) {
      // Secondary dramatic angled cross-slash + shockwave ring!
      this.slashes.push(makeRibbon(0x4df0e6, 0.75, 0.92, 0.22));
      this.spawnShockRing(x, 0.2, z, 0xffe066, range * 1.15, 0.3);
    }
  }

  private updateSlashRibbon(s: DynamicSlashFx): void {
    const t = Math.min(1, s.age / s.maxAge);
    // 0-30%: head whips rapidly across arc; 30-100%: tail chases head to sharpen and vanish!
    const headProg = 1 - Math.pow(1 - Math.min(1, t / 0.34), 4);
    const tailProg = t < 0.2 ? 0 : Math.pow((t - 0.2) / 0.8, 2.2);
    const aStart = -s.halfArc + tailProg * (s.halfArc * 2.08);
    const aEnd = -s.halfArc + headProg * (s.halfArc * 2.12);

    const segs = 24;
    const pos = s.geo.attributes.position as BufferAttribute;
    const inPos = s.innerGeo.attributes.position as BufferAttribute;
    const arr = pos.array as Float32Array;
    const inArr = inPos.array as Float32Array;

    for (let i = 0; i <= segs; i++) {
      const f = i / segs;
      const a = aStart + (aEnd - aStart) * f;
      // Crescent profile: tapered needle tail -> fat blade belly -> razor tip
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

      inArr[idx] = ca * razorR;
      inArr[idx + 1] = 0;
      inArr[idx + 2] = sa * razorR;
      inArr[idx + 3] = ca * outerR;
      inArr[idx + 4] = 0;
      inArr[idx + 5] = sa * outerR;
    }
    pos.needsUpdate = true;
    inPos.needsUpdate = true;
    (s.mesh.material as MeshBasicMaterial).opacity = (1 - t) * 0.92;
    (s.innerMesh.material as MeshBasicMaterial).opacity = Math.max(0, 1 - t * 1.15);
  }

  spawnAfterimage(x: number, y: number, z: number, facingAngle: number): void {
    const mat = new MeshBasicMaterial({
      color: 0x4df0e6,
      transparent: true,
      opacity: 0.48,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const m = new Mesh(this.afterimageGeo, mat);
    m.position.set(x, y + 0.72, z);
    m.rotation.y = facingAngle;
    this.group.add(m);
    this.afterimages.push({ mesh: m, age: 0, maxAge: 0.16 });
  }

  spawnChargeSuckParticle(targetX: number, targetY: number, targetZ: number): void {
    const a = this.rand() * Math.PI * 2;
    const rad = 1.9 + this.rand() * 0.9;
    const mat = new MeshBasicMaterial({
      color: this.rand() > 0.4 ? 0x4df0e6 : 0xffe066,
      transparent: true,
      opacity: 0.9,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const m = new Mesh(this.chargeDotGeo, mat);
    const sx = targetX + Math.cos(a) * rad;
    const sy = targetY + 0.4 + this.rand() * 1.1;
    const sz = targetZ + Math.sin(a) * rad;
    m.position.set(sx, sy, sz);
    this.group.add(m);
    this.chargeParticles.push({ mesh: m, sx, sy, sz, age: 0, duration: 0.22 });
  }

  spawnShockRing(x: number, y: number, z: number, color: number, endScale: number, maxAge: number, verticalDir?: { x: number; z: number }): void {
    const geo = new RingGeometry(0.87, 1.0, 32);
    if (!verticalDir) geo.rotateX(-Math.PI / 2);
    const mat = new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.48,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new Mesh(geo, mat);
    mesh.position.set(x, y, z);
    if (verticalDir) {
      mesh.rotation.y = Math.atan2(verticalDir.x, verticalDir.z);
    }
    mesh.scale.setScalar(0.28);
    this.group.add(mesh);
    this.rings.push({ mesh, age: 0, maxAge, endScale });
  }

  spawnParryStarburst(x: number, y: number, z: number, color = 0xffe066): void {
    const g = new Group();
    g.position.set(x, y, z);
    const mat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const arm1 = new Mesh(this.starArm1Geo, mat);
    const arm2 = new Mesh(this.starArm2Geo, mat);
    arm1.rotation.x = -0.82;
    arm2.rotation.x = -0.82;
    const core = new Mesh(this.starCoreGeo, mat);
    g.add(arm1, arm2, core);
    this.group.add(g);
    this.flashes.push({ group: g, mats: [mat], age: 0, maxAge: 0.24 });

    this.spawnShockRing(x, 0.22, z, color, 4.2, 0.26);
    this.spawnShockRing(x, 0.26, z, 0xffffff, 3.0, 0.2);
  }

  /** Zero-GC cone-directed stretched impact sparks! */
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
      this.spAge[idx] = 0;
      this.spMaxAge[idx] = 0.16 + this.rand() * 0.14;
      this.spActive[idx] = 1;
      this.sparkMesh.setColorAt(idx, this.tmpCol);
    }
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
      const sp = new Sprite(
        new SpriteMaterial({
          map: this.glowTex,
          color: i % 2 === 0 ? 0xf5c676 : 0x4df0e6,
          transparent: true,
          opacity: 0.96,
          blending: AdditiveBlending,
          depthWrite: false,
        }),
      );
      sp.scale.set(0.9, 0.9, 1);
      const sy = Math.max(-3.2, y);
      sp.position.set(x, sy, z);
      this.group.add(sp);
      this.stardustOrbs.push({
        mesh: sp,
        sx: x,
        sy,
        sz: z,
        cx: (x + playerX) * 0.5 + (this.rand() - 0.5) * 4.5,
        cy: 4.8 + this.rand() * 2.5,
        cz: (z + playerZ) * 0.5 + (this.rand() - 0.5) * 4.5,
        age: -i * 0.045,
        duration: 0.56 + i * 0.04,
        onArrive: i === 0 ? onOrbArrive : undefined,
      });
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

    // 2. Stretched directional spark pool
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
      this.spVy[i]! -= 16 * dt;
      this.spX[i]! += this.spVx[i]! * dt;
      this.spY[i]! += this.spVy[i]! * dt;
      this.spZ[i]! += this.spVz[i]! * dt;
      const t = this.spAge[i]! / this.spMaxAge[i]!;
      const lenScale = (1 - t) * 1.15;
      this.dummy.position.set(this.spX[i]!, this.spY[i]!, this.spZ[i]!);
      this.dummy.rotation.set(0, Math.atan2(this.spVx[i]!, this.spVz[i]!), 0);
      this.dummy.scale.set(1 - t * 0.5, 1 - t * 0.5, lenScale);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.visible = anySpark;
    if (anySpark) this.sparkMesh.instanceMatrix.needsUpdate = true;

    // 3. Sweeping crescent slashes
    for (let i = this.slashes.length - 1; i >= 0; i--) {
      const s = this.slashes[i]!;
      s.age += dt;
      if (s.age >= s.maxAge) {
        this.group.remove(s.mesh, s.innerMesh);
        s.geo.dispose();
        s.innerGeo.dispose();
        (s.mesh.material as MeshBasicMaterial).dispose();
        (s.innerMesh.material as MeshBasicMaterial).dispose();
        this.slashes.splice(i, 1);
        continue;
      }
      this.updateSlashRibbon(s);
    }

    // 4. Shock rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]!;
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.group.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as MeshBasicMaterial).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(0.3 + ease * r.endScale);
      (r.mesh.material as MeshBasicMaterial).opacity = (1 - t) * 0.9;
    }

    // 5. Muzzle flashes & parry starbursts (zero GPU leak!)
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i]!;
      f.age += dt;
      if (f.age >= f.maxAge) {
        this.group.remove(f.group);
        for (let m = 0; m < f.mats.length; m++) f.mats[m]!.dispose();
        this.flashes.splice(i, 1);
        continue;
      }
      const t = f.age / f.maxAge;
      f.group.scale.setScalar(1 + t * 0.55);
      for (let m = 0; m < f.mats.length; m++) {
        f.mats[m]!.opacity = Math.pow(1 - t, 1.5);
      }
    }

    // 5b. Chain lightning arcs
    for (let i = this.lightningArcs.length - 1; i >= 0; i--) {
      const l = this.lightningArcs[i]!;
      l.age += dt;
      if (l.age >= l.maxAge) {
        this.group.remove(l.line);
        l.geo.dispose();
        l.mat.dispose();
        this.lightningArcs.splice(i, 1);
        continue;
      }
      l.mat.opacity = 1 - l.age / l.maxAge;
    }

    // 6. Dash afterimage ghosts
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i]!;
      a.age += dt;
      if (a.age >= a.maxAge) {
        this.group.remove(a.mesh);
        (a.mesh.material as MeshBasicMaterial).dispose();
        this.afterimages.splice(i, 1);
        continue;
      }
      const t = a.age / a.maxAge;
      (a.mesh.material as MeshBasicMaterial).opacity = (1 - t) * 0.48;
      a.mesh.scale.setScalar(1 - t * 0.16);
    }

    // 7. Charge-suction particles converging into player blade
    for (let i = this.chargeParticles.length - 1; i >= 0; i--) {
      const cp = this.chargeParticles[i]!;
      cp.age += dt;
      if (cp.age >= cp.duration) {
        this.group.remove(cp.mesh);
        (cp.mesh.material as MeshBasicMaterial).dispose();
        this.chargeParticles.splice(i, 1);
        continue;
      }
      const t = Math.pow(cp.age / cp.duration, 2);
      cp.mesh.position.set(
        cp.sx + (playerX - cp.sx) * t,
        cp.sy + (0.85 - cp.sy) * t,
        cp.sz + (playerZ - cp.sz) * t,
      );
      cp.mesh.scale.setScalar(1 - t * 0.7);
    }

    // 8. Auto-returning abyssal stardust orbs
    for (let i = this.stardustOrbs.length - 1; i >= 0; i--) {
      const orb = this.stardustOrbs[i]!;
      orb.age += dt;
      if (orb.age < 0) continue;
      if (orb.age >= orb.duration) {
        orb.onArrive?.();
        this.group.remove(orb.mesh);
        (orb.mesh.material as SpriteMaterial).dispose();
        this.stardustOrbs.splice(i, 1);
        continue;
      }
      const t = orb.age / orb.duration;
      const u = 1 - t;
      orb.mesh.position.set(
        u * u * orb.sx + 2 * u * t * orb.cx + t * t * playerX,
        u * u * orb.sy + 2 * u * t * orb.cy + t * t * 1.1,
        u * u * orb.sz + 2 * u * t * orb.cz + t * t * playerZ,
      );
      orb.mesh.scale.setScalar(0.95 * (1 - t * 0.4));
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
    this.afterimageGeo.dispose();
    this.chargeDotGeo.dispose();
    this.flashFinGeo.dispose();
    this.flashCoreGeo.dispose();
    this.starArm1Geo.dispose();
    this.starArm2Geo.dispose();
    this.starCoreGeo.dispose();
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
    for (const s of this.sniperLaserPool) {
      s.line.geometry.dispose();
      s.mat.dispose();
    }
  }
}
