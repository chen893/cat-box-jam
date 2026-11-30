import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector4,
} from 'three';
import {
  octagonRadiusAt,
  SeededRng,
  type ArchipelagoMap,
  type CraterMark,
  type IslandTheme,
  type IslandZone,
} from '@aurora-voxel/core';
import { createSoftGlowTexture } from './sky.ts';
import { createStylizedVoxelMaterial, VoxelGridBuilder } from './voxel-baker.ts';

export interface ArchipelagoScene {
  group: Group;
  update(
    time: number,
    unlockedStage: number,
    craters: readonly CraterMark[],
    map: ArchipelagoMap,
    extractingStage: number,
    extractionProgress: number,
  ): void;
  dispose(): void;
}

interface BridgeBarrierVisual {
  toStage: number;
  barrierMesh: Mesh;
  barrierMat: MeshBasicMaterial;
  guideMesh: Mesh;
  guideMat: MeshBasicMaterial;
}

interface ExtractionPortalVisual {
  stageIndex: number;
  outerRing: Mesh;
  outerMat: MeshBasicMaterial;
  innerDisc: Mesh;
  innerMat: MeshBasicMaterial;
  progressRing: Mesh;
  progressMat: MeshBasicMaterial;
  beamMesh: Mesh;
  beamMat: ShaderMaterial;
}

export function createArchipelagoScene(map: ArchipelagoMap): ArchipelagoScene {
  const group = new Group();
  group.name = 'celestial-archipelago';
  const rng = new SeededRng(map.seed ^ 0x5f3759df);
  const dummy = new Object3D();
  const tmpColor = new Color();

  const disposables: Array<{ dispose(): void }> = [];
  const timeUniform = { value: 0 };
  const craterUniforms: Vector4[] = [];
  for (let i = 0; i < 8; i++) craterUniforms.push(new Vector4(0, 0, 0, 0));

  // Shared themed terrace material builder (real PCFSoftShadowMap receiver!)
  const makeTerraceMaterial = (zone: IslandZone): MeshLambertMaterial => {
    const pal = getThemePalette(zone.theme);
    const mat = new MeshLambertMaterial({ color: 0xffffff });
    mat.customProgramCacheKey = () => `aurora-arch-terrace-${zone.theme}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uCraters = { value: craterUniforms };
      shader.uniforms.uCenter = { value: new Vector4(zone.cx, zone.cz, zone.radius, zone.holeRadius) };
      shader.uniforms.uStoneA = { value: new Color(pal.stoneA) };
      shader.uniforms.uStoneB = { value: new Color(pal.stoneB) };
      shader.uniforms.uMetalCol = { value: new Color(pal.metal) };
      shader.uniforms.uCenterCol = { value: new Color(pal.center) };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec4 uCraters[8];
          uniform vec4 uCenter;
          uniform vec3 uStoneA;
          uniform vec3 uStoneB;
          uniform vec3 uMetalCol;
          uniform vec3 uCenterCol;
          varying vec3 vWorldPos;
          float hash21(vec2 p) {
            p = fract(p * vec2(127.1, 311.7));
            p += dot(p, p + 19.19);
            return fract(p.x * p.y);
          }
          float vnoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                       mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
          }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec2 xz = vWorldPos.xz;
          vec2 local = xz - uCenter.xy;

          // Monument-Valley / Hades Staggered Running-Bond Ancient Flagstones (ZERO bathroom grid!)
          vec2 warp = vec2(vnoise(xz * 0.45) - 0.5, vnoise(xz * 0.45 + 7.3) - 0.5) * 0.14;
          vec2 p = (xz + warp) * vec2(0.36, 0.54);
          float row = floor(p.y);
          p.x += mod(row, 2.0) * 0.5;
          vec2 slabId = floor(p);
          vec2 slabUv = fract(p);
          float slabRand = hash21(slabId);
          float macroVar = vnoise(xz * 0.11);
          float fineGrain = vnoise(xz * 2.8) * 0.055 + vnoise(xz * 0.75) * 0.045;

          vec3 col = mix(uStoneB, uStoneA, 0.28 + 0.72 * smoothstep(0.12, 0.88, slabRand * 0.7 + macroVar * 0.3));
          col *= (0.94 + fineGrain);

          // Soft directional stone slab bevel (warm sun lip top-left, cool recessed mortar bottom-right)
          float seamX = min(slabUv.x, 1.0 - slabUv.x);
          float seamY = min(slabUv.y, 1.0 - slabUv.y);
          float seam = min(seamX * 1.45, seamY);
          float mortar = smoothstep(0.0, 0.052, seam);
          float sunBevel = smoothstep(0.04, 0.12, slabUv.x) * smoothstep(0.04, 0.12, slabUv.y);
          float shadowBevel = smoothstep(0.04, 0.11, 1.0 - slabUv.x) * smoothstep(0.04, 0.11, 1.0 - slabUv.y);
          col *= mix(0.76, 1.0, mortar);
          col += vec3(0.035, 0.03, 0.022) * (1.0 - sunBevel) * mortar;
          col -= vec3(0.03, 0.028, 0.032) * (1.0 - shadowBevel) * mortar;

          // Subtle weathered micro-cracks & outer cliff moss patina
          float crackLine = smoothstep(0.84, 0.94, vnoise(xz * 3.2 + vec2(4.1, 1.9))) * smoothstep(0.45, 0.75, slabRand);
          col *= (1.0 - crackLine * 0.16);
          float rC = length(local);
          float edgeMoss = smoothstep(uCenter.z * 0.62, uCenter.z * 0.94, rC) * smoothstep(0.54, 0.82, vnoise(xz * 0.65 + 3.1));
          col = mix(col, vec3(0.24, 0.38, 0.34), edgeMoss * 0.24);

          // Refined double-line inlaid antique-bronze Astrolabe Courtyard Filigree (subtle, noble, never CAD neon!)
          float rInner = max(3.9, uCenter.w + 2.6);
          float r1 = smoothstep(0.09, 0.02, abs(rC - rInner)) + smoothstep(0.06, 0.015, abs(rC - (rInner + 0.38))) * 0.55;
          float r2 = smoothstep(0.08, 0.02, abs(rC - (uCenter.z * 0.64)));
          float diag = min(abs(local.x), abs(local.y));
          float axis = smoothstep(0.065, 0.015, diag) * smoothstep(uCenter.z * 0.66, uCenter.z * 0.58, rC) * smoothstep(rInner - 0.1, rInner + 0.2, rC);
          float copperMask = clamp(r1 + r2 * 0.65 + axis * 0.42, 0.0, 1.0);
          col = mix(col, uCenterCol * (0.94 + fineGrain), smoothstep(rInner + 0.15, rInner - 0.25, rC) * 0.38);
          col = mix(col, uMetalCol * 0.88, copperMask * 0.52);

          // Organic Scorched Blast Craters
          for (int i = 0; i < 8; i++) {
            vec4 cr = uCraters[i];
            if (cr.z > 0.05) {
              vec2 rel = xz - cr.xy;
              float nEdge = vnoise(xz * 2.4) * 0.36;
              float d = length(rel) * (0.85 + nEdge);
              float scorch = smoothstep(cr.z * 1.28, cr.z * 0.45, d);
              float core = smoothstep(cr.z * 0.68, cr.z * 0.12, d);
              col = mix(col, vec3(0.15, 0.14, 0.17), scorch * 0.62);
              col = mix(col, vec3(0.09, 0.08, 0.10), core * 0.75);
              float emberFade = clamp(1.0 - cr.w * 0.38, 0.0, 1.0);
              float crack = smoothstep(0.68, 0.88, vnoise(rel * 3.8 + vec2(1.7, 3.1)));
              col += vec3(0.85, 0.34, 0.08) * crack * core * emberFade * 0.65;
            }
          }
          diffuseColor.rgb = col;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.08, 0.11, 0.19));
          #include <dithering_fragment>`,
        );
    };
    disposables.push(mat);
    return mat;
  };

  // Organic dual-layer noise caustics water shader (NO polka-dot sin*cos grid!)
  const waterMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: timeUniform },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      float whash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(whash(i), whash(i + vec2(1.0, 0.0)), f.x),
                   mix(whash(i + vec2(0.0, 1.0)), whash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 uv = vUv;
        float n1 = wnoise(uv * 5.5 + vec2(uTime * 0.32, -uTime * 0.24));
        float n2 = wnoise(uv * 9.0 - vec2(uTime * 0.26, uTime * 0.38));
        float caustic = pow(clamp(n1 * n2 * 2.15, 0.0, 1.0), 2.2);
        float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float depth = smoothstep(0.0, 0.34, edgeDist);
        vec3 shallowCol = vec3(0.24, 0.78, 0.82);
        vec3 deepCol = vec3(0.07, 0.21, 0.40);
        vec3 col = mix(shallowCol, deepCol, depth);
        col += vec3(0.55, 0.94, 0.96) * caustic * 0.55;
        float foam = smoothstep(0.06, 0.012, edgeDist);
        col = mix(col, vec3(0.86, 0.96, 0.98), foam * 0.45);
        gl_FragColor = vec4(col, mix(0.55, 0.82, depth));
      }
    `,
  });
  disposables.push(waterMat);

  // Accumulate all cliff blocks, bonsais, lanterns across ALL 4 islands + 3 bridges into unified InstancedMeshes!
  const cliffBlocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; c: number }> = [];
  const allCypress: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allCrystals: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allLanterns: Array<{ x: number; z: number; color: number }> = [];

  const basaltUpper = [0x2a334a, 0x333e57, 0x3d4963];
  const basaltDeep = [0x1c2336, 0x222a40, 0x171d2e];

  // === 1. Build ALL 4 Distinct Island Geometries ===
  for (const zone of map.zones) {
    const pal = getThemePalette(zone.theme);
    const topMat = makeTerraceMaterial(zone);

    if (zone.shape === 'twin_fortress') {
      // REAL HOLLOW-CENTER TWIN-COURTYARD FORTRESS: 4 stone slabs framing an open central abyss pit!
      const hw = zone.halfW;
      const hd = zone.halfD;
      const hhw = zone.holeHalfW;
      const hhd = zone.holeHalfD;
      const sideW = hw - hhw;
      const topBottomD = hd - hhd;
      const slabs: Array<[number, number, number, number]> = [
        // West wing, East wing, North bridge slab, South bridge slab
        [zone.cx - hhw - sideW * 0.5, zone.cz, sideW, hd * 2],
        [zone.cx + hhw + sideW * 0.5, zone.cz, sideW, hd * 2],
        [zone.cx, zone.cz - hhd - topBottomD * 0.5, hhw * 2, topBottomD],
        [zone.cx, zone.cz + hhd + topBottomD * 0.5, hhw * 2, topBottomD],
      ];
      for (const [sx, sz, w, d] of slabs) {
        const g = new PlaneGeometry(w, d, 4, 4).rotateX(-Math.PI / 2);
        const m = new Mesh(g, topMat);
        m.position.set(sx, 0, sz);
        m.receiveShadow = true;
        group.add(m);
        disposables.push(g);
      }
      // Outer rim & hanging basalt cliffs around rectangular perimeter
      for (let x = -hw; x <= hw; x += 2.6) {
        for (const s of [-1, 1]) {
          const h = rng.range(2.6, 5.0);
          cliffBlocks.push({ x: zone.cx + x, y: -0.24, z: zone.cz + s * hd, sx: 2.7, sy: 0.5, sz: 0.75, ry: 0, c: pal.rim });
          cliffBlocks.push({ x: zone.cx + x, y: -0.5 - h * 0.5, z: zone.cz + s * (hd - 0.5), sx: 2.2, sy: h, sz: 1.8, ry: 0, c: rng.pick(basaltUpper) });
        }
      }
      for (let z = -hd + 2; z <= hd - 2; z += 2.6) {
        for (const s of [-1, 1]) {
          const h = rng.range(2.6, 5.0);
          cliffBlocks.push({ x: zone.cx + s * hw, y: -0.24, z: zone.cz + z, sx: 0.75, sy: 0.5, sz: 2.7, ry: 0, c: pal.rim });
          cliffBlocks.push({ x: zone.cx + s * (hw - 0.5), y: -0.5 - h * 0.5, z: zone.cz + z, sx: 1.8, sy: h, sz: 2.2, ry: 0, c: rng.pick(basaltUpper) });
        }
      }
      // Glowing ember-basalt inner chasm coping so the central pit is 100% unmistakable!
      cliffBlocks.push({ x: zone.cx, y: -0.2, z: zone.cz - hhd, sx: hhw * 2 + 0.6, sy: 0.48, sz: 0.55, ry: 0, c: 0xd96836 });
      cliffBlocks.push({ x: zone.cx, y: -0.2, z: zone.cz + hhd, sx: hhw * 2 + 0.6, sy: 0.48, sz: 0.55, ry: 0, c: 0xd96836 });
      cliffBlocks.push({ x: zone.cx - hhw, y: -0.2, z: zone.cz, sx: 0.55, sy: 0.48, sz: hhd * 2, ry: 0, c: 0xd96836 });
      cliffBlocks.push({ x: zone.cx + hhw, y: -0.2, z: zone.cz, sx: 0.55, sy: 0.48, sz: hhd * 2, ry: 0, c: 0xd96836 });
    } else if (zone.shape === 'ring') {
      // REAL HOLLOW DONUT RING ISLAND (giant 14.8m central abyss pit!)
      const g = new RingGeometry(zone.holeRadius, zone.radius, 48, 3).rotateX(-Math.PI / 2);
      const m = new Mesh(g, topMat);
      m.position.set(zone.cx, 0, zone.cz);
      m.receiveShadow = true;
      group.add(m);
      disposables.push(g);

      // Outer & inner basalt cliff rims
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const ox = zone.cx + Math.cos(a) * (zone.radius - 0.35);
        const oz = zone.cz + Math.sin(a) * (zone.radius - 0.35);
        const h = rng.range(2.8, 5.4);
        cliffBlocks.push({ x: ox, y: -0.26, z: oz, sx: 2.2, sy: 0.55, sz: 1.1, ry: -a + Math.PI * 0.5, c: pal.rim });
        cliffBlocks.push({ x: ox, y: -0.55 - h * 0.5, z: oz, sx: 2.0, sy: h, sz: 1.9, ry: -a, c: rng.pick(basaltUpper) });
      }
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const ix = zone.cx + Math.cos(a) * (zone.holeRadius + 0.2);
        const iz = zone.cz + Math.sin(a) * (zone.holeRadius + 0.2);
        const h = rng.range(2.2, 4.0);
        cliffBlocks.push({ x: ix, y: -0.22, z: iz, sx: 1.6, sy: 0.46, sz: 0.7, ry: -a + Math.PI * 0.5, c: 0x4df0e6 });
        cliffBlocks.push({ x: ix, y: -0.5 - h * 0.5, z: iz, sx: 1.5, sy: h, sz: 1.4, ry: -a, c: rng.pick(basaltDeep) });
      }
    } else {
      // Octagon (Stage 1) or Towering Boss Citadel (Stage 4) with recessed mirror pool!
      const topGeo = buildOctagonTerraceGeometry(zone);
      const topMesh = new Mesh(topGeo, topMat);
      topMesh.receiveShadow = true;
      group.add(topMesh);
      disposables.push(topGeo);

      const segs = zone.stageIndex === 4 ? 44 : 32;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const r = octagonRadiusAt(zone.radius, a) - 0.35;
        const x = zone.cx + Math.cos(a) * r;
        const z = zone.cz + Math.sin(a) * r;
        const h = rng.range(2.6, zone.stageIndex === 4 ? 6.4 : 4.6);
        cliffBlocks.push({ x, y: -0.26, z, sx: 1.95, sy: 0.56, sz: 1.15, ry: -a + Math.PI * 0.5, c: pal.rim });
        cliffBlocks.push({ x, y: -0.55 - h * 0.5, z, sx: 1.85, sy: h, sz: 1.85, ry: -a, c: rng.pick(basaltUpper) });
      }
      // Deep stalactite under-spires
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const kr = rng.range(2.5, zone.radius * 0.6);
        const h = rng.range(4.0, 8.0);
        cliffBlocks.push({
          x: zone.cx + Math.cos(a) * kr,
          y: -1.8 - h * 0.5,
          z: zone.cz + Math.sin(a) * kr,
          sx: rng.range(2.4, 4.0),
          sy: h,
          sz: rng.range(2.4, 4.0),
          ry: 0,
          c: rng.pick(basaltDeep),
        });
      }
    }

    // Mirror pool: crisp architectural basin (no jagged polar mesh recess!)
    if (zone.pool) {
      const p = zone.pool;
      const bedGeo = new PlaneGeometry(p.halfW * 2, p.halfD * 2).rotateX(-Math.PI / 2);
      const bedMat = new MeshLambertMaterial({ color: 0x0e2a42 });
      const bedMesh = new Mesh(bedGeo, bedMat);
      bedMesh.position.set(p.x, 0.014, p.z);
      bedMesh.receiveShadow = true;
      group.add(bedMesh);
      disposables.push(bedGeo, bedMat);

      const wg = new PlaneGeometry(p.halfW * 2 - 0.04, p.halfD * 2 - 0.04).rotateX(-Math.PI / 2);
      const wm = new Mesh(wg, waterMat);
      wm.position.set(p.x, 0.036, p.z);
      group.add(wm);
      disposables.push(wg);
      for (const s of [-1, 1]) {
        cliffBlocks.push({ x: p.x, y: 0.06, z: p.z + s * (p.halfD + 0.16), sx: p.halfW * 2 + 0.64, sy: 0.14, sz: 0.34, ry: 0, c: 0xbcb2a1 });
        cliffBlocks.push({ x: p.x + s * (p.halfW + 0.16), y: 0.06, z: p.z, sx: 0.34, sy: 0.14, sz: p.halfD * 2 + 0.34, ry: 0, c: 0xbcb2a1 });
      }
    }

    for (const b of zone.bonsais) {
      if (b.kind === 'golden_cypress') allCypress.push({ x: b.x, z: b.z, sc: b.scale, ry: b.rotationY });
      else allCrystals.push({ x: b.x, z: b.z, sc: b.scale, ry: b.rotationY });
    }
    for (const l of zone.lights) allLanterns.push({ x: l.x, z: l.z, color: l.color });
  }

  // === 2. Build ALL 3 REAL Walkable Stone Bridges + Interactive Energy Barriers! ===
  const bridgeBarriers: BridgeBarrierVisual[] = [];
  const bridgeMat = new MeshLambertMaterial({ color: 0xd4ccbd });
  disposables.push(bridgeMat);

  for (const bridge of map.bridges) {
    const dx = bridge.x2 - bridge.x1;
    const dz = bridge.z2 - bridge.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const mx = (bridge.x1 + bridge.x2) * 0.5;
    const mz = (bridge.z1 + bridge.z2) * 0.5;

    // Main walkable bridge deck slab (overlaps island edges cleanly by +4m!)
    const deckGeo = new BoxGeometry(len + 4.4, 0.52, bridge.halfWidth * 2);
    const deckMesh = new Mesh(deckGeo, bridgeMat);
    deckMesh.position.set(mx, -0.25, mz);
    deckMesh.rotation.y = -angle;
    deckMesh.receiveShadow = true;
    group.add(deckMesh);
    disposables.push(deckGeo);

    // Sculpted stepping joints & glowing runic side curbs + underside piers along the bridge!
    const segCount = Math.max(4, Math.round(len / 3.2));
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    for (let s = 0; s <= segCount; s++) {
      const t = s / segCount;
      const bx = bridge.x1 + dx * t;
      const bz = bridge.z1 + dz * t;
      // Side curbs (visual clear edge of narrow bridge!)
      for (const side of [-1, 1]) {
        cliffBlocks.push({
          x: bx + px * side * (bridge.halfWidth - 0.16),
          y: 0.08,
          z: bz + pz * side * (bridge.halfWidth - 0.16),
          sx: 1.9,
          sy: 0.24,
          sz: 0.28,
          ry: -angle,
          c: s % 2 === 0 ? 0xd98a36 : 0x4df0e6,
        });
      }
      // Basalt support pillar beneath bridge
      if (s > 0 && s < segCount && s % 2 === 0) {
        cliffBlocks.push({
          x: bx,
          y: -2.4,
          z: bz,
          sx: 1.6,
          sy: 4.2,
          sz: bridge.halfWidth * 1.5,
          ry: -angle,
          c: 0x252d42,
        });
      }
    }

    // Twin copper gate pylons flanking the bridge entrance
    for (const side of [-1, 1]) {
      cliffBlocks.push({
        x: bridge.gateX + px * side * (bridge.halfWidth + 0.25),
        y: 1.35,
        z: bridge.gateZ + pz * side * (bridge.halfWidth + 0.25),
        sx: 0.65,
        sy: 2.7,
        sz: 0.65,
        ry: -angle,
        c: 0xd98a36,
      });
    }

    // Glowing Crimson/Gold Energy Barrier Wall (disappears when island is cleared!)
    const barrierGeo = new PlaneGeometry(bridge.halfWidth * 2.1, 2.5);
    const barrierMat = new MeshBasicMaterial({
      color: 0xff4c6a,
      transparent: true,
      opacity: 0.62,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const barrierMesh = new Mesh(barrierGeo, barrierMat);
    barrierMesh.position.set(bridge.gateX, 1.25, bridge.gateZ);
    barrierMesh.rotation.y = -angle + Math.PI * 0.5;
    group.add(barrierMesh);
    disposables.push(barrierGeo, barrierMat);

    // Glowing Cyan Bridge Walk-Guide Strip (lights up ONLY when bridge unlocks!)
    const guideGeo = new PlaneGeometry(len * 0.85, 0.72).rotateX(-Math.PI / 2);
    const guideMat = new MeshBasicMaterial({
      color: 0x4df0e6,
      transparent: true,
      opacity: 0.42,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const guideMesh = new Mesh(guideGeo, guideMat);
    guideMesh.position.set(mx, 0.04, mz);
    guideMesh.rotation.y = -angle;
    guideMesh.visible = false;
    group.add(guideMesh);
    disposables.push(guideGeo, guideMat);

    bridgeBarriers.push({
      toStage: bridge.toStage,
      barrierMesh,
      barrierMat,
      guideMesh,
      guideMat,
    });
  }

  // === 2b. Build ALL 4 Sculpted 3D Extraction Portals (Forged-Copper Obelisks + Feathered Energy Shader Beam!) ===
  const portalVisuals: ExtractionPortalVisual[] = [];
  const portalObelisks: Array<{ x: number; z: number; ry: number }> = [];
  const portalPedestalGeo = new CylinderGeometry(2.45, 2.75, 0.18, 8);
  const portalPedestalMat = new MeshLambertMaterial({ color: 0x333e54 });
  const portalTrimGeo = new RingGeometry(2.12, 2.48, 8).rotateX(-Math.PI / 2);
  const portalTrimMat = new MeshBasicMaterial({ color: 0xc98f3a, side: DoubleSide });
  const portalStarGeo = new RingGeometry(0.75, 1.02, 6).rotateX(-Math.PI / 2);
  const portalStarMat = new MeshBasicMaterial({ color: 0x86a6be, transparent: true, opacity: 0.58, side: DoubleSide });
  const portalOuterGeo = new RingGeometry(1.75, 2.02, 32).rotateX(-Math.PI / 2);
  const portalInnerGeo = new CircleGeometry(1.72, 24).rotateX(-Math.PI / 2);
  const portalProgGeo = new RingGeometry(1.15, 1.72, 32).rotateX(-Math.PI / 2);
  const portalBeamGeo = new CylinderGeometry(1.55, 2.05, 8.2, 24, 1, true);
  disposables.push(
    portalPedestalGeo,
    portalPedestalMat,
    portalTrimGeo,
    portalTrimMat,
    portalStarGeo,
    portalStarMat,
    portalOuterGeo,
    portalInnerGeo,
    portalProgGeo,
    portalBeamGeo,
  );

  for (const zone of map.zones) {
    const pt = zone.portal;
    const ped = new Mesh(portalPedestalGeo, portalPedestalMat);
    ped.position.set(pt.x, -0.01, pt.z);
    ped.receiveShadow = true;
    ped.frustumCulled = false;
    group.add(ped);

    const trim = new Mesh(portalTrimGeo, portalTrimMat);
    trim.position.set(pt.x, 0.085, pt.z);
    trim.frustumCulled = false;
    group.add(trim);

    const star = new Mesh(portalStarGeo, portalStarMat);
    star.position.set(pt.x, 0.09, pt.z);
    star.frustumCulled = false;
    group.add(star);

    // 4 Sculpted Voxel Forged-Copper Obelisks with emerald lanterns (ZERO green unitBox sticks!)
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      portalObelisks.push({
        x: pt.x + Math.cos(a) * (pt.radius + 0.16),
        z: pt.z + Math.sin(a) * (pt.radius + 0.16),
        ry: -a + Math.PI * 0.5,
      });
    }

    const outerMat = new MeshBasicMaterial({
      color: 0x3df5b0,
      transparent: true,
      opacity: 0.22,
      side: DoubleSide,
      depthWrite: false,
    });
    const outerRing = new Mesh(portalOuterGeo, outerMat);
    outerRing.position.set(pt.x, 0.12, pt.z);
    outerRing.frustumCulled = false;
    group.add(outerRing);

    const innerMat = new MeshBasicMaterial({
      color: 0x2ceaa3,
      transparent: true,
      opacity: 0.08,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const innerDisc = new Mesh(portalInnerGeo, innerMat);
    innerDisc.position.set(pt.x, 0.10, pt.z);
    innerDisc.frustumCulled = false;
    group.add(innerDisc);

    const progressMat = new MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const progressRing = new Mesh(portalProgGeo, progressMat);
    progressRing.position.set(pt.x, 0.14, pt.z);
    progressRing.visible = false;
    progressRing.frustumCulled = false;
    group.add(progressRing);

    // Feathered gradient + swirling starlight ribbon beam (ZERO harsh opaque green cylinder edge!)
    const beamMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: {
        uTime: timeUniform,
        uColor: { value: new Color(zone.stageIndex === 4 ? 0xffe066 : 0x3df5b0) },
        uIntensity: { value: 0.42 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float bottomFade = smoothstep(0.0, 0.14, vUv.y);
          float topFade = pow(1.0 - vUv.y, 1.85);
          float streak1 = sin(vUv.x * 25.1327 + vUv.y * 5.0 - uTime * 3.6) * 0.5 + 0.5;
          float streak2 = sin(vUv.x * 50.2655 - vUv.y * 8.0 - uTime * 5.2) * 0.5 + 0.5;
          float rib = 0.42 + 0.40 * pow(streak1, 2.0) + 0.25 * pow(streak2, 3.0);
          float alpha = bottomFade * topFade * rib * uIntensity;
          gl_FragColor = vec4(uColor * (0.95 + 0.4 * (1.0 - vUv.y)), alpha);
        }`,
    });
    const beamMesh = new Mesh(portalBeamGeo, beamMat);
    beamMesh.position.set(pt.x, 4.15, pt.z);
    beamMesh.visible = false;
    beamMesh.frustumCulled = false;
    group.add(beamMesh);

    disposables.push(outerMat, innerMat, progressMat, beamMat);
    portalVisuals.push({
      stageIndex: zone.stageIndex,
      outerRing,
      outerMat,
      innerDisc,
      innerMat,
      progressRing,
      progressMat,
      beamMesh,
      beamMat,
    });
  }

  // === 3. Unified Batched Cliffs, Bonsai, Crystals & Lanterns (4 InstancedMeshes total!) ===
  const unitBox = new BoxGeometry(1, 1, 1);
  const cliffMat = new MeshLambertMaterial({ color: 0xffffff });
  const cliffInst = new InstancedMesh(unitBox, cliffMat, Math.max(1, cliffBlocks.length));
  cliffInst.frustumCulled = false;
  cliffInst.receiveShadow = true;
  for (let i = 0; i < cliffBlocks.length; i++) {
    const b = cliffBlocks[i]!;
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    cliffInst.setMatrixAt(i, dummy.matrix);
    cliffInst.setColorAt(i, tmpColor.setHex(b.c));
  }
  cliffInst.count = cliffBlocks.length;
  cliffInst.instanceMatrix.needsUpdate = true;
  if (cliffInst.instanceColor) cliffInst.instanceColor.needsUpdate = true;
  group.add(cliffInst);
  disposables.push(unitBox, cliffMat, cliffInst);

  const voxelMat = createStylizedVoxelMaterial();
  const cypressGeo = bakeGoldenCypressGeometry();
  const cypressInst = new InstancedMesh(cypressGeo, voxelMat, Math.max(1, allCypress.length));
  cypressInst.frustumCulled = false;
  cypressInst.castShadow = true;
  cypressInst.receiveShadow = true;
  for (let i = 0; i < allCypress.length; i++) {
    const b = allCypress[i]!;
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.setScalar(b.sc);
    dummy.updateMatrix();
    cypressInst.setMatrixAt(i, dummy.matrix);
  }
  cypressInst.count = allCypress.length;
  cypressInst.instanceMatrix.needsUpdate = true;
  group.add(cypressInst);
  disposables.push(voxelMat, cypressGeo, cypressInst);

  const crystalGeo = bakeAuroraCrystalGeometry();
  const crystalMat = createStylizedVoxelMaterial({ emissiveHex: 0x2ceaa3, emissiveIntensity: 0.34 });
  const crystalInst = new InstancedMesh(crystalGeo, crystalMat, Math.max(1, allCrystals.length));
  crystalInst.frustumCulled = false;
  crystalInst.castShadow = true;
  crystalInst.receiveShadow = true;
  for (let i = 0; i < allCrystals.length; i++) {
    const b = allCrystals[i]!;
    dummy.position.set(b.x, 0, b.z);
    dummy.rotation.set(0, b.ry, 0);
    dummy.scale.setScalar(b.sc);
    dummy.updateMatrix();
    crystalInst.setMatrixAt(i, dummy.matrix);
  }
  crystalInst.count = allCrystals.length;
  crystalInst.instanceMatrix.needsUpdate = true;
  group.add(crystalInst);
  disposables.push(crystalGeo, crystalMat, crystalInst);

  const lanternGeo = bakeCopperLanternGeometry();
  const lanternInst = new InstancedMesh(lanternGeo, voxelMat, Math.max(1, allLanterns.length));
  lanternInst.frustumCulled = false;
  lanternInst.castShadow = true;
  const glowTex = createSoftGlowTexture();
  const glowSprites: Sprite[] = [];
  for (let i = 0; i < allLanterns.length; i++) {
    const l = allLanterns[i]!;
    dummy.position.set(l.x, 0, l.z);
    dummy.rotation.set(0, i * 0.78, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lanternInst.setMatrixAt(i, dummy.matrix);

    const spMat = new SpriteMaterial({
      map: glowTex,
      color: l.color,
      transparent: true,
      opacity: 0.36,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const sp = new Sprite(spMat);
    sp.position.set(l.x, 1.92, l.z);
    sp.scale.set(1.45, 1.45, 1);
    group.add(sp);
    glowSprites.push(sp);
    disposables.push(spMat);
  }
  lanternInst.count = allLanterns.length;
  lanternInst.instanceMatrix.needsUpdate = true;
  group.add(lanternInst);
  disposables.push(lanternGeo, lanternInst, glowTex);

  // Sculpted Voxel Forged-Copper Portal Obelisks (replaces solid green placeholder boxes!)
  const obeliskGeo = bakePortalObeliskGeometry();
  const obeliskInst = new InstancedMesh(obeliskGeo, voxelMat, Math.max(1, portalObelisks.length));
  obeliskInst.frustumCulled = false;
  obeliskInst.castShadow = true;
  obeliskInst.receiveShadow = true;
  for (let i = 0; i < portalObelisks.length; i++) {
    const ob = portalObelisks[i]!;
    dummy.position.set(ob.x, 0, ob.z);
    dummy.rotation.set(0, ob.ry, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    obeliskInst.setMatrixAt(i, dummy.matrix);
  }
  obeliskInst.count = portalObelisks.length;
  obeliskInst.instanceMatrix.needsUpdate = true;
  group.add(obeliskInst);
  disposables.push(obeliskGeo, obeliskInst);

  return {
    group,
    update(
      time: number,
      unlockedStage: number,
      craters: readonly CraterMark[],
      liveMap: ArchipelagoMap,
      extractingStage: number,
      extractionProgress: number,
    ) {
      timeUniform.value = time;
      const start = Math.max(0, craters.length - 8);
      for (let i = 0; i < 8; i++) {
        const cr = craters[start + i];
        if (cr) craterUniforms[i]!.set(cr.x, cr.z, cr.radius, cr.age);
        else craterUniforms[i]!.set(0, 0, 0, 0);
      }
      for (let i = 0; i < bridgeBarriers.length; i++) {
        const bb = bridgeBarriers[i]!;
        const unlocked = unlockedStage >= bb.toStage;
        bb.barrierMesh.visible = !unlocked;
        if (!unlocked) {
          bb.barrierMat.opacity = 0.45 + Math.sin(time * 5.2 + i) * 0.16;
        }
        // Show glowing cyan floor walk-guide on the newest unlocked bridge!
        const highlightGuide = unlockedStage === bb.toStage;
        bb.guideMesh.visible = highlightGuide;
        if (highlightGuide) {
          bb.guideMat.opacity = 0.25 + Math.sin(time * 6.5) * 0.15;
        }
      }
      // Update all 4 Extraction Portals!
      for (let i = 0; i < portalVisuals.length; i++) {
        const pv = portalVisuals[i]!;
        const zone = liveMap.zones[pv.stageIndex - 1];
        const active = Boolean(zone?.portal.active);
        const channeling = active && extractingStage === pv.stageIndex && extractionProgress > 0.01;
        const isBossPortal = pv.stageIndex === 4;

        pv.outerRing.rotation.y = time * (channeling ? 3.8 : active ? 1.5 : 0.35);
        pv.outerMat.color.setHex(channeling ? 0xffe066 : isBossPortal && active ? 0xffd866 : 0x3df5b0);
        pv.outerMat.opacity = active ? 0.72 + Math.sin(time * 5.5) * 0.18 : 0.2;
        pv.innerMat.opacity = active ? 0.24 + Math.sin(time * 4.5) * 0.08 : 0.05;

        pv.beamMesh.visible = active;
        if (active) {
          pv.beamMesh.rotation.y = time * (channeling ? 2.4 : 0.85);
          const sc = channeling ? 1.0 + extractionProgress * 0.24 : 1.0;
          pv.beamMesh.scale.set(sc, 1, sc);
          (pv.beamMat.uniforms.uColor!.value as Color).setHex(
            channeling ? 0xffe066 : isBossPortal ? 0xffd866 : 0x3df5b0,
          );
          pv.beamMat.uniforms.uIntensity!.value = channeling
            ? 0.56 + extractionProgress * 0.32
            : 0.36 + Math.sin(time * 4.0) * 0.06;
        }

        pv.progressRing.visible = channeling;
        if (channeling) {
          const progScale = 0.3 + extractionProgress * 0.92;
          pv.progressRing.scale.set(progScale, 1, progScale);
          pv.progressMat.opacity = 0.85;
        }
      }
      for (let i = 0; i < glowSprites.length; i++) {
        const pulse = 1.4 + Math.sin(time * 2.5 + i * 1.1) * 0.12;
        glowSprites[i]!.scale.set(pulse, pulse, 1);
      }
    },
    dispose() {
      for (let i = 0; i < disposables.length; i++) {
        disposables[i]!.dispose();
      }
    },
  };
}

function getThemePalette(theme: IslandTheme): {
  stoneA: number;
  stoneB: number;
  metal: number;
  center: number;
  rim: number;
} {
  if (theme === 'kiln_bombs') {
    return { stoneA: 0xd8b498, stoneB: 0xb68466, metal: 0xe86b2c, center: 0x8f6b5c, rim: 0xc29376 };
  }
  if (theme === 'cliff_gauntlet') {
    return { stoneA: 0xb5c5d4, stoneB: 0x8a9eb2, metal: 0x4df0e6, center: 0x5d7088, rim: 0x9eb0c4 };
  }
  if (theme === 'boss_sanctum') {
    return { stoneA: 0x625658, stoneB: 0x453b40, metal: 0xf5a63d, center: 0x2e2730, rim: 0x594d52 };
  }
  return { stoneA: 0xd9d1c0, stoneB: 0xbfb39d, metal: 0xc98232, center: 0xb2a99c, rim: 0xd1cab9 };
}

function bakePortalObeliskGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 14, 6);
  // Stepped dark basalt plinth
  b.box(0, 0, 0, 5, 1, 5, 0x283146);
  b.box(1, 2, 1, 4, 3, 4, 0x3a4661);
  // Forged antique-bronze pillar shaft + ivory ceramic bands
  b.box(1, 4, 1, 4, 8, 4, 0x9e672c);
  b.box(2, 5, 1, 3, 7, 4, 0xe8e1d2);
  b.box(1, 5, 2, 4, 7, 3, 0xe8e1d2);
  // Gold crown cradle + luminous emerald jade beacon crystal
  b.box(0, 9, 0, 5, 9, 5, 0xd9963b);
  b.box(1, 10, 1, 4, 12, 4, 0x2ceaa3);
  b.box(2, 11, 2, 3, 12, 3, 0x9ffff0);
  b.box(2, 13, 2, 3, 13, 3, 0xf5c676);
  return b.bake(0.135);
}

function buildOctagonTerraceGeometry(zone: IslandZone): BufferGeometry {
  const sectors = 64;
  const rings = 12;
  const positions: number[] = [zone.cx, 0, zone.cz];
  const indices: number[] = [];

  for (let rIdx = 1; rIdx <= rings; rIdx++) {
    const frac = rIdx / rings;
    for (let s = 0; s < sectors; s++) {
      const a = (s / sectors) * Math.PI * 2;
      const rad = octagonRadiusAt(zone.radius, a) * frac;
      const x = zone.cx + Math.cos(a) * rad;
      const z = zone.cz + Math.sin(a) * rad;
      positions.push(x, 0, z);
    }
  }

  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }
  for (let rIdx = 1; rIdx < rings; rIdx++) {
    const base0 = 1 + (rIdx - 1) * sectors;
    const base1 = 1 + rIdx * sectors;
    for (let s = 0; s < sectors; s++) {
      const next = (s + 1) % sectors;
      indices.push(base0 + s, base0 + next, base1 + next);
      indices.push(base0 + s, base1 + next, base1 + s);
    }
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function bakeGoldenCypressGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 18, 14);
  b.box(5, 0, 5, 8, 2, 8, 0x4f3526);
  b.box(6, 3, 6, 7, 7, 7, 0x5c3e2c);
  b.box(5, 6, 5, 8, 7, 8, 0x6b4a34);
  b.ellipsoid(7, 9, 7, 5.4, 2.2, 5.2, 0xc97b32);
  b.ellipsoid(5.2, 10.2, 6.5, 3.6, 1.8, 3.5, 0xde9a3c);
  b.ellipsoid(8.5, 11.4, 7.6, 3.8, 2.0, 3.6, 0xebae4a);
  b.ellipsoid(6.8, 13.6, 6.8, 3.2, 2.0, 3.1, 0xf2c25c);
  b.ellipsoid(7.0, 15.6, 7.0, 1.8, 1.3, 1.8, 0xffe08a);
  return b.bake(0.16);
}

function bakeAuroraCrystalGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(10, 16, 10);
  b.box(2, 0, 2, 7, 2, 7, 0x2c344a);
  b.box(3, 2, 3, 6, 11, 6, 0x2ceaa3);
  b.box(4, 12, 4, 5, 14, 5, 0x8efcf0);
  b.box(1, 2, 4, 2, 7, 6, 0x4df0e6);
  b.box(7, 2, 3, 8, 8, 5, 0x35d6b8);
  b.box(4, 2, 7, 6, 6, 8, 0x7efce8);
  return b.bake(0.145);
}

function bakeCopperLanternGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 14, 6);
  b.box(1, 0, 1, 4, 1, 4, 0x2b3347);
  b.box(2, 2, 2, 3, 8, 3, 0x353f57);
  b.box(1, 9, 1, 4, 9, 4, 0xd98a36);
  b.box(2, 10, 2, 3, 11, 3, 0xffe07d);
  b.box(1, 12, 1, 4, 12, 4, 0x2b3347);
  b.box(2, 13, 2, 3, 13, 3, 0xd98a36);
  return b.bake(0.16);
}
