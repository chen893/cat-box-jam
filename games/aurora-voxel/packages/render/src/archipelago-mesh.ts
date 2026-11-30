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
  Vector3,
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
    focusZ?: number,
  ): void;
  dispose(): void;
}

interface BridgeBarrierVisual {
  toStage: number;
  barrierMesh: Mesh;
  barrierMat: ShaderMaterial;
  guideMesh: Mesh;
  guideMat: ShaderMaterial;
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

export function createArchipelagoScene(
  map: ArchipelagoMap,
  heroOccPos: Vector3 = new Vector3(0, 0, 999),
): ArchipelagoScene {
  const group = new Group();
  group.name = 'celestial-archipelago';
  const rng = new SeededRng(map.seed ^ 0x5f3759df);
  const dummy = new Object3D();
  const tmpColor = new Color();

  const disposables: Array<{ dispose(): void }> = [];
  const timeUniform = { value: 0 };
  const craterUniforms: Vector4[] = [];
  for (let i = 0; i < 8; i++) craterUniforms.push(new Vector4(0, 0, 0, 0));

  // Shared themed terrace material builder (real PCFSoftShadowMap receiver + baked lantern pools + astrolabe mosaic!)
  const makeTerraceMaterial = (zone: IslandZone): MeshLambertMaterial => {
    const pal = getThemePalette(zone.theme);
    const lanternVecs: Vector4[] = [];
    for (let i = 0; i < 4; i++) {
      const l = zone.lights[i];
      if (l) lanternVecs.push(new Vector4(l.x, l.z, l.radius, l.intensity));
      else lanternVecs.push(new Vector4(0, 0, 0, 0));
    }
    const lanternTint = new Color(zone.lights[0]?.color ?? 0xf5b952);
    // Center the Lobby/Island-1 astrolabe medallion at (0, 3.8) where the hero stands in Lobby!
    const medallionCx = zone.stageIndex === 1 ? 0.0 : zone.cx;
    const medallionCz = zone.stageIndex === 1 ? 3.8 : zone.cz;

    const mat = new MeshLambertMaterial({ color: 0xffffff });
    mat.customProgramCacheKey = () => `aurora-arch-terrace-v3-${zone.stageIndex}-${zone.theme}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = timeUniform;
      shader.uniforms.uCraters = { value: craterUniforms };
      shader.uniforms.uCenter = { value: new Vector4(zone.cx, zone.cz, zone.radius, zone.holeRadius) };
      shader.uniforms.uMedallion = { value: new Vector4(medallionCx, medallionCz, zone.stageIndex, 0) };
      shader.uniforms.uLanterns = { value: lanternVecs };
      shader.uniforms.uLanternCol = { value: lanternTint };
      shader.uniforms.uStoneA = { value: new Color(pal.stoneA) };
      shader.uniforms.uStoneB = { value: new Color(pal.stoneB) };
      shader.uniforms.uMetalCol = { value: new Color(pal.metal) };
      shader.uniforms.uCenterCol = { value: new Color(pal.center) };
      shader.uniforms.uMossCol = { value: new Color(pal.moss) };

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
          uniform vec4 uMedallion;
          uniform vec4 uLanterns[4];
          uniform vec3 uLanternCol;
          uniform vec3 uStoneA;
          uniform vec3 uStoneB;
          uniform vec3 uMetalCol;
          uniform vec3 uCenterCol;
          uniform vec3 uMossCol;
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
          vec2 medLocal = xz - uMedallion.xy;

          // Hand-dressed staggered ancient temple flagstones with organic stone color depth
          vec2 warp = vec2(vnoise(xz * 0.42) - 0.5, vnoise(xz * 0.42 + 7.3) - 0.5) * 0.16;
          vec2 p = (xz + warp) * vec2(0.38, 0.56);
          float row = floor(p.y);
          p.x += mod(row, 2.0) * 0.5 + (hash21(vec2(row, 3.7)) - 0.5) * 0.12;
          vec2 slabId = floor(p);
          vec2 slabUv = fract(p);
          float slabRand = hash21(slabId);
          float macroVar = vnoise(xz * 0.095);
          float fineGrain = vnoise(xz * 3.1) * 0.05 + vnoise(xz * 0.85) * 0.045;

          vec3 col = mix(uStoneB, uStoneA, 0.22 + 0.78 * smoothstep(0.08, 0.92, slabRand * 0.62 + macroVar * 0.38));
          col *= (0.94 + fineGrain);

          // Crisp chiseled stone bevel & recessed mortar (moss/glaze tinted mortar in outer rings)
          float seamX = min(slabUv.x, 1.0 - slabUv.x);
          float seamY = min(slabUv.y, 1.0 - slabUv.y);
          float seam = min(seamX * 1.45, seamY);
          float mortar = smoothstep(0.0, 0.056, seam);
          float sunBevel = smoothstep(0.04, 0.13, slabUv.x) * smoothstep(0.04, 0.13, slabUv.y);
          float shadowBevel = smoothstep(0.04, 0.12, 1.0 - slabUv.x) * smoothstep(0.04, 0.12, 1.0 - slabUv.y);
          float rC = length(local);
          float edgeMoss = smoothstep(uCenter.z * 0.48, uCenter.z * 0.92, rC) * smoothstep(0.38, 0.78, vnoise(xz * 0.55 + 3.1));
          vec3 mortarCol = mix(col * 0.72, uMossCol * 0.82, edgeMoss * 0.65);
          col = mix(mortarCol, col, mortar);
          col += vec3(0.042, 0.036, 0.026) * (1.0 - sunBevel) * mortar;
          col -= vec3(0.034, 0.032, 0.038) * (1.0 - shadowBevel) * mortar;

          // Lush organic moss & lichen patches near outer island cliffs
          col = mix(col, uMossCol, edgeMoss * 0.38);

          // Ornate Inlaid Celestial Astrolabe Plaza Medallion (breaks up flat tile monotony!)
          float rM = length(medLocal);
          float angM = atan(medLocal.y, medLocal.x);
          if (uCenter.w < 0.5 && (uMedallion.z < 1.5 || uMedallion.z > 3.5)) {
            float innerDisc = smoothstep(4.65, 4.42, rM);
            float coreDisc = smoothstep(2.35, 2.18, rM);
            col = mix(col, uCenterCol * (0.92 + fineGrain), innerDisc * 0.56);
            col = mix(col, uCenterCol * 0.72, coreDisc * 0.48);

            float ringA = smoothstep(0.09, 0.022, abs(rM - 4.55));
            float ringB = smoothstep(0.07, 0.018, abs(rM - 4.15));
            float ringC = smoothstep(0.08, 0.02, abs(rM - 2.28));
            float spokes = smoothstep(0.055, 0.014, abs(sin(angM * 4.0)) * rM * 0.25) * smoothstep(4.5, 4.2, rM) * smoothstep(2.2, 2.5, rM);
            float ticks = smoothstep(0.65, 0.92, cos(angM * 24.0)) * smoothstep(0.22, 0.04, abs(rM - 4.35));
            float inlay = clamp(ringA + ringB * 0.75 + ringC * 0.9 + spokes * 0.65 + ticks * 0.55, 0.0, 1.0);
            col = mix(col, uMetalCol * 1.06, inlay * 0.72);

            // Subtle luminous star-jade filigree accents inside the astrolabe ring
            float jadeStar = smoothstep(0.05, 0.012, abs(rM - (3.15 + 0.32 * cos(angM * 6.0))));
            col = mix(col, vec3(0.28, 0.86, 0.80), jadeStar * 0.34);
          } else {
            // Outer walkway bronze guide ring on hollow / twin-fortress islands
            float rWalk = max(6.8, uCenter.w + 4.2);
            float walkRing = smoothstep(0.09, 0.02, abs(rC - rWalk)) + smoothstep(0.07, 0.018, abs(rC - (uCenter.z * 0.72))) * 0.65;
            col = mix(col, uMetalCol * 0.95, clamp(walkRing, 0.0, 1.0) * 0.52);
          }

          // Warm flickering copper-lantern light pools baked directly onto surrounding flagstones!
          float pulse = 0.94 + 0.06 * sin(uTime * 3.4);
          for (int li = 0; li < 4; li++) {
            vec4 lt = uLanterns[li];
            if (lt.z > 0.1) {
              float ld = length(xz - lt.xy);
              float falloff = pow(clamp(1.0 - ld / lt.z, 0.0, 1.0), 2.1) * lt.w * pulse;
              col += uLanternCol * falloff * 0.28;
            }
          }

          // Auto-healing Scorched Blast Craters (fiery when fresh, cleanly fades out so zero permanent dirty smudges!)
          for (int i = 0; i < 8; i++) {
            vec4 cr = uCraters[i];
            if (cr.z > 0.05) {
              float lifeFade = smoothstep(8.5, 1.8, cr.w);
              if (lifeFade > 0.01) {
                vec2 rel = xz - cr.xy;
                float nEdge = vnoise(xz * 2.6) * 0.32;
                float d = length(rel) * (0.86 + nEdge);
                float scorch = smoothstep(cr.z * 1.15, cr.z * 0.42, d) * lifeFade;
                float core = smoothstep(cr.z * 0.62, cr.z * 0.12, d) * lifeFade;
                col = mix(col, vec3(0.16, 0.14, 0.18), scorch * 0.52);
                col = mix(col, vec3(0.10, 0.08, 0.12), core * 0.64);
                float emberFade = clamp(1.0 - cr.w * 0.36, 0.0, 1.0);
                float crack = smoothstep(0.64, 0.88, vnoise(rel * 4.0 + vec2(1.7, 3.1)));
                col += vec3(0.95, 0.42, 0.10) * crack * core * emberFade * 0.82;
              }
            }
          }
          diffuseColor.rgb = col;`,
        )
        .replace(
          '#include <dithering_fragment>',
          `gl_FragColor.rgb = max(gl_FragColor.rgb, vec3(0.07, 0.10, 0.18));
          #include <dithering_fragment>`,
        );
    };
    disposables.push(mat);
    return mat;
  };

  // Shimmering Star-Kiln Mirror Pool Shader (aurora reflections + lotus-jade caustics + crisp stepped rim!)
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
        float n1 = wnoise(uv * 6.0 + vec2(uTime * 0.30, -uTime * 0.22));
        float n2 = wnoise(uv * 10.5 - vec2(uTime * 0.24, uTime * 0.34));
        float caustic = pow(clamp(n1 * n2 * 2.25, 0.0, 1.0), 2.1);
        float edgeDist = min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y));
        float depth = smoothstep(0.0, 0.30, edgeDist);
        vec3 shallowCol = vec3(0.22, 0.82, 0.84);
        vec3 deepCol = vec3(0.06, 0.18, 0.36);
        vec3 auroraRefl = vec3(0.35, 0.92, 0.78) * (0.5 + 0.5 * sin(uv.x * 7.0 + uv.y * 4.0 + uTime * 0.8));
        vec3 col = mix(shallowCol, deepCol, depth) + auroraRefl * 0.12;
        col += vec3(0.65, 0.98, 0.96) * caustic * 0.58;
        float rippleRing = smoothstep(0.025, 0.0, abs(edgeDist - (0.045 + 0.012 * sin(uTime * 2.4 + uv.x * 9.0))));
        float foam = smoothstep(0.045, 0.008, edgeDist) + rippleRing * 0.35;
        col = mix(col, vec3(0.88, 0.98, 1.0), clamp(foam * 0.55, 0.0, 0.75));
        gl_FragColor = vec4(col, mix(0.84, 0.96, depth));
      }
    `,
  });
  disposables.push(waterMat);

  // Molten Kiln Chasm Shader for Island 2 ("熔釉双桥堡") central furnace pit!
  const magmaPitMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: timeUniform },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      float mhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float mnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mhash(i), mhash(i + vec2(1.0, 0.0)), f.x),
                   mix(mhash(i + vec2(0.0, 1.0)), mhash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        vec2 c = vUv - 0.5;
        float edge = max(abs(c.x), abs(c.y)) * 2.0;
        float n1 = mnoise(vUv * 4.8 + vec2(uTime * 0.18, -uTime * 0.14));
        float n2 = mnoise(vUv * 8.8 - vec2(uTime * 0.24, uTime * 0.20));
        float veins = smoothstep(0.32, 0.78, n1 * 0.58 + n2 * 0.42);
        vec3 crust = vec3(0.16, 0.07, 0.11);
        vec3 glaze = mix(vec3(0.92, 0.32, 0.12), vec3(1.0, 0.82, 0.30), smoothstep(0.45, 0.86, veins));
        vec3 col = mix(crust, glaze, 0.28 + veins * 0.68);
        float wallGlow = smoothstep(0.55, 1.0, edge);
        col += vec3(0.96, 0.44, 0.14) * wallGlow * 0.36;
        gl_FragColor = vec4(col, 0.96);
      }
    `,
  });
  disposables.push(magmaPitMat);

  // Accumulate all cliff blocks, bonsais, lanterns, portal parts across ALL 4 islands + 3 bridges!
  const cliffBlocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; c: number }> = [];
  const allCypress: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allCrystals: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allLanterns: Array<{ x: number; z: number; color: number }> = [];
  const bridgePylons: Array<{ x: number; z: number; ry: number }> = [];

  const basaltUpper = [0x2c3650, 0x35415e, 0x3f4d6b];
  const basaltDeep = [0x1c2336, 0x222b42, 0x171d2e];

  // === 1. Build ALL 4 Distinct Island Geometries ===
  const zoneVisualGroups: Array<{ cz: number; grp: Group }> = [];
  for (const zone of map.zones) {
    const zGrp = new Group();
    group.add(zGrp);
    zoneVisualGroups.push({ cz: zone.cz, grp: zGrp });
    const pal = getThemePalette(zone.theme);
    const topMat = makeTerraceMaterial(zone);

    if (zone.shape === 'twin_fortress') {
      // REAL HOLLOW-CENTER TWIN-COURTYARD FORTRESS: 4 stone slabs framing a sunken molten-glaze kiln pit!
      const hw = zone.halfW;
      const hd = zone.halfD;
      const hhw = zone.holeHalfW;
      const hhd = zone.holeHalfD;
      const sideW = hw - hhw;
      const topBottomD = hd - hhd;
      const slabs: Array<[number, number, number, number]> = [
        [zone.cx - hhw - sideW * 0.5, zone.cz, sideW, hd * 2],
        [zone.cx + hhw + sideW * 0.5, zone.cz, sideW, hd * 2],
        [zone.cx, zone.cz - hhd - topBottomD * 0.5, hhw * 2, topBottomD],
        [zone.cx, zone.cz + hhd + topBottomD * 0.5, hhw * 2, topBottomD],
      ];
      const slabPos: number[] = [];
      const slabIdx: number[] = [];
      for (const [sx, sz, w, d] of slabs) {
        const base = slabPos.length / 3;
        const x0 = sx - w * 0.5;
        const x1 = sx + w * 0.5;
        const z0 = sz - d * 0.5;
        const z1 = sz + d * 0.5;
        slabPos.push(x0, 0, z1, x1, 0, z1, x1, 0, z0, x0, 0, z0);
        slabIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const fortressGeo = new BufferGeometry();
      fortressGeo.setAttribute('position', new BufferAttribute(new Float32Array(slabPos), 3));
      fortressGeo.setIndex(slabIdx);
      fortressGeo.computeVertexNormals();
      const fortressMesh = new Mesh(fortressGeo, topMat);
      fortressMesh.receiveShadow = true;
      zGrp.add(fortressMesh);
      disposables.push(fortressGeo);
      // Continuous beveled outer coping + hanging basalt cliffs around rectangular perimeter
      cliffBlocks.push({ x: zone.cx, y: -0.22, z: zone.cz - hd, sx: hw * 2 + 0.3, sy: 0.44, sz: 0.65, ry: 0, c: pal.rim });
      cliffBlocks.push({ x: zone.cx, y: -0.22, z: zone.cz + hd, sx: hw * 2 + 0.3, sy: 0.44, sz: 0.65, ry: 0, c: pal.rim });
      cliffBlocks.push({ x: zone.cx - hw, y: -0.22, z: zone.cz, sx: 0.65, sy: 0.44, sz: hd * 2 + 0.3, ry: 0, c: pal.rim });
      cliffBlocks.push({ x: zone.cx + hw, y: -0.22, z: zone.cz, sx: 0.65, sy: 0.44, sz: hd * 2 + 0.3, ry: 0, c: pal.rim });
      for (let x = -hw + 1.5; x <= hw - 1.5; x += 3.0) {
        for (const s of [-1, 1]) {
          const h = rng.range(2.8, 5.2);
          cliffBlocks.push({ x: zone.cx + x, y: -0.45 - h * 0.5, z: zone.cz + s * (hd - 0.55), sx: 2.6, sy: h, sz: 1.8, ry: 0, c: rng.pick(basaltUpper) });
        }
      }
      for (let z = -hd + 2; z <= hd - 2; z += 3.0) {
        for (const s of [-1, 1]) {
          const h = rng.range(2.8, 5.2);
          cliffBlocks.push({ x: zone.cx + s * (hw - 0.55), y: -0.45 - h * 0.5, z: zone.cz + z, sx: 1.8, sy: h, sz: 2.6, ry: 0, c: rng.pick(basaltUpper) });
        }
      }
      // Deep inner furnace chasm walls + forged-bronze coping + corner bollards + sunken molten kiln glaze floor!
      cliffBlocks.push({ x: zone.cx, y: -0.18, z: zone.cz - hhd, sx: hhw * 2 + 0.56, sy: 0.42, sz: 0.46, ry: 0, c: 0xc97434 });
      cliffBlocks.push({ x: zone.cx, y: -0.18, z: zone.cz + hhd, sx: hhw * 2 + 0.56, sy: 0.42, sz: 0.46, ry: 0, c: 0xc97434 });
      cliffBlocks.push({ x: zone.cx - hhw, y: -0.18, z: zone.cz, sx: 0.46, sy: 0.42, sz: hhd * 2, ry: 0, c: 0xc97434 });
      cliffBlocks.push({ x: zone.cx + hhw, y: -0.18, z: zone.cz, sx: 0.46, sy: 0.42, sz: hhd * 2, ry: 0, c: 0xc97434 });
      // Warm kiln-terracotta brick walls down to the glowing molten glaze pool at y = -1.55
      cliffBlocks.push({ x: zone.cx, y: -0.92, z: zone.cz - hhd + 0.15, sx: hhw * 2, sy: 1.45, sz: 0.35, ry: 0, c: 0x5c3438 });
      cliffBlocks.push({ x: zone.cx, y: -0.92, z: zone.cz + hhd - 0.15, sx: hhw * 2, sy: 1.45, sz: 0.35, ry: 0, c: 0x5c3438 });
      cliffBlocks.push({ x: zone.cx - hhw + 0.15, y: -0.92, z: zone.cz, sx: 0.35, sy: 1.45, sz: hhd * 2, ry: 0, c: 0x5c3438 });
      cliffBlocks.push({ x: zone.cx + hhw - 0.15, y: -0.92, z: zone.cz, sx: 0.35, sy: 1.45, sz: hhd * 2, ry: 0, c: 0x5c3438 });
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          cliffBlocks.push({
            x: zone.cx + sx * (hhw + 0.08),
            y: 0.12,
            z: zone.cz + sz * (hhd + 0.08),
            sx: 0.62,
            sy: 0.42,
            sz: 0.62,
            ry: 0,
            c: 0xf5b952,
          });
        }
      }
      const magmaGeo = new PlaneGeometry(hhw * 2 - 0.16, hhd * 2 - 0.16).rotateX(-Math.PI / 2);
      const magmaMesh = new Mesh(magmaGeo, magmaPitMat);
      magmaMesh.position.set(zone.cx, -1.55, zone.cz);
      zGrp.add(magmaMesh);
      disposables.push(magmaGeo);
    } else if (zone.shape === 'ring') {
      // REAL HOLLOW DONUT RING ISLAND ("裂隙星环") with sunken celestial rift astrolabe!
      const g = new RingGeometry(zone.holeRadius, zone.radius, 40, 1).rotateX(-Math.PI / 2);
      const m = new Mesh(g, topMat);
      m.position.set(zone.cx, 0, zone.cz);
      m.receiveShadow = true;
      zGrp.add(m);
      disposables.push(g);

      const ringRimGeo = new RingGeometry(zone.holeRadius - 0.06, zone.holeRadius + 0.32, 56).rotateX(-Math.PI / 2);
      const ringRimMat = new MeshBasicMaterial({
        color: 0x4df0e6,
        transparent: true,
        opacity: 0.62,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const ringRimMesh = new Mesh(ringRimGeo, ringRimMat);
      ringRimMesh.position.set(zone.cx, 0.03, zone.cz);
      zGrp.add(ringRimMesh);

      // Sunken glowing star-rift astrolabe deep inside the central hole (y = -3.8m)
      const sunkenGeo = new RingGeometry(zone.holeRadius * 0.48, zone.holeRadius * 0.56, 36).rotateX(-Math.PI / 2);
      const sunkenMat = new MeshBasicMaterial({
        color: 0x5be8ff,
        transparent: true,
        opacity: 0.34,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const sunkenMesh = new Mesh(sunkenGeo, sunkenMat);
      sunkenMesh.position.set(zone.cx, -3.6, zone.cz);
      zGrp.add(sunkenMesh);
      disposables.push(ringRimGeo, ringRimMat, sunkenGeo, sunkenMat);

      // Smooth overlapping cliff skirt blocks (no ugly piano-key gaps above y=0!)
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        const ox = zone.cx + Math.cos(a) * (zone.radius - 0.32);
        const oz = zone.cz + Math.sin(a) * (zone.radius - 0.32);
        const h = rng.range(2.8, 5.4);
        cliffBlocks.push({ x: ox, y: -0.26, z: oz, sx: 3.9, sy: 0.5, sz: 0.85, ry: -a + Math.PI * 0.5, c: pal.rim });
        cliffBlocks.push({ x: ox, y: -0.52 - h * 0.5, z: oz, sx: 2.8, sy: h, sz: 1.9, ry: -a + Math.PI * 0.5, c: rng.pick(basaltUpper) });
      }
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const ix = zone.cx + Math.cos(a) * (zone.holeRadius + 0.22);
        const iz = zone.cz + Math.sin(a) * (zone.holeRadius + 0.22);
        const h = rng.range(2.4, 4.2);
        cliffBlocks.push({ x: ix, y: -0.24, z: iz, sx: 2.5, sy: 0.46, sz: 0.65, ry: -a + Math.PI * 0.5, c: 0x3da8b8 });
        cliffBlocks.push({ x: ix, y: -0.48 - h * 0.5, z: iz, sx: 2.1, sy: h, sz: 1.3, ry: -a + Math.PI * 0.5, c: rng.pick(basaltDeep) });
      }
    } else {
      // Octagon (Stage 1 Sanctuary) or Grand Boss Citadel (Stage 4)
      const topGeo = buildOctagonTerraceGeometry(zone);
      const topMesh = new Mesh(topGeo, topMat);
      topMesh.receiveShadow = true;
      zGrp.add(topMesh);
      disposables.push(topGeo);

      const segs = zone.stageIndex === 4 ? 48 : 36;
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const r = octagonRadiusAt(zone.radius, a) - 0.32;
        const x = zone.cx + Math.cos(a) * r;
        const z = zone.cz + Math.sin(a) * r;
        const h = rng.range(2.8, zone.stageIndex === 4 ? 6.6 : 4.8);
        cliffBlocks.push({ x, y: -0.26, z, sx: 3.6, sy: 0.5, sz: 0.9, ry: -a + Math.PI * 0.5, c: pal.rim });
        cliffBlocks.push({ x, y: -0.52 - h * 0.5, z, sx: 2.4, sy: h, sz: 1.9, ry: -a + Math.PI * 0.5, c: rng.pick(basaltUpper) });
      }
      // Deep stalactite under-spires + glowing kiln crystal heart beneath the island
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const kr = rng.range(2.5, zone.radius * 0.62);
        const h = rng.range(4.2, 8.2);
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

    // Mirror pool: stepped travertine + antique-bronze inlaid basin!
    if (zone.pool) {
      const p = zone.pool;
      const wg = new PlaneGeometry(p.halfW * 2 - 0.04, p.halfD * 2 - 0.04).rotateX(-Math.PI / 2);
      const wm = new Mesh(wg, waterMat);
      wm.position.set(p.x, 0.032, p.z);
      zGrp.add(wm);
      disposables.push(wg);

      // Stepped stone rim + bronze corner finials
      for (const s of [-1, 1]) {
        cliffBlocks.push({ x: p.x, y: 0.055, z: p.z + s * (p.halfD + 0.18), sx: p.halfW * 2 + 0.72, sy: 0.13, sz: 0.36, ry: 0, c: 0xc8beab });
        cliffBlocks.push({ x: p.x + s * (p.halfW + 0.18), y: 0.055, z: p.z, sx: 0.36, sy: 0.13, sz: p.halfD * 2 + 0.36, ry: 0, c: 0xc8beab });
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          cliffBlocks.push({
            x: p.x + sx * (p.halfW + 0.18),
            y: 0.11,
            z: p.z + sz * (p.halfD + 0.18),
            sx: 0.48,
            sy: 0.18,
            sz: 0.48,
            ry: 0,
            c: 0xd99438,
          });
        }
      }
    }

    for (const b of zone.bonsais) {
      if (b.kind === 'golden_cypress') allCypress.push({ x: b.x, z: b.z, sc: b.scale, ry: b.rotationY });
      else allCrystals.push({ x: b.x, z: b.z, sc: b.scale, ry: b.rotationY });
    }
    for (const l of zone.lights) allLanterns.push({ x: l.x, z: l.z, color: l.color });
  }

  // === 2. Build ALL 3 Sculpted Flagstone & Bronze Causeway Bridges + Rune Energy Barriers! ===
  const bridgeBarriers: BridgeBarrierVisual[] = [];
  const bridgeMat = new MeshLambertMaterial({ color: 0xffffff });
  bridgeMat.customProgramCacheKey = () => 'aurora-causeway-bridge-v3';
  bridgeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLocalPos;
        varying vec3 vBridgeWorld;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocalPos = position;
        vBridgeWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLocalPos;
        varying vec3 vBridgeWorld;
        float bhash(vec2 p) {
          p = fract(p * vec2(127.1, 311.7));
          p += dot(p, p + 19.19);
          return fract(p.x * p.y);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Carved staggered stone causeway tiles + forged-bronze curb inlays + central rune groove
        vec2 bp = vec2(vLocalPos.x * 0.55, vLocalPos.z * 0.72);
        float brow = floor(bp.y + 8.0);
        bp.x += mod(brow, 2.0) * 0.5;
        vec2 bid = floor(bp);
        vec2 buv = fract(bp);
        float brand = bhash(bid);
        vec3 stone = mix(vec3(0.68, 0.64, 0.58), vec3(0.84, 0.80, 0.72), brand);
        float bseam = smoothstep(0.0, 0.075, min(min(buv.x, 1.0 - buv.x), min(buv.y, 1.0 - buv.y)));
        stone *= mix(0.72, 1.0, bseam);

        float absZ = abs(vLocalPos.z);
        // Forged antique-bronze side rails & central astrolabe rune channel
        float railMask = smoothstep(2.35, 2.55, absZ);
        float innerTrim = smoothstep(0.10, 0.025, abs(absZ - 2.22));
        float centerGroove = smoothstep(0.46, 0.34, absZ);
        float centerBrass = smoothstep(0.08, 0.02, abs(absZ - 0.44));
        stone = mix(stone, vec3(0.24, 0.28, 0.38), centerGroove * 0.62);
        stone = mix(stone, vec3(0.82, 0.54, 0.22), clamp(railMask * 0.85 + innerTrim * 0.75 + centerBrass * 0.7, 0.0, 1.0));
        if (vLocalPos.y < 0.15) {
          stone = mix(vec3(0.20, 0.24, 0.35), stone, 0.28);
        }
        diffuseColor.rgb = stone;`,
      );
  };
  disposables.push(bridgeMat);

  const bridgeVisualGroups: Array<{ mz: number; grp: Group }> = [];
  for (const bridge of map.bridges) {
    const dx = bridge.x2 - bridge.x1;
    const dz = bridge.z2 - bridge.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const mx = (bridge.x1 + bridge.x2) * 0.5;
    const mz = (bridge.z1 + bridge.z2) * 0.5;
    const bGrp = new Group();
    group.add(bGrp);
    bridgeVisualGroups.push({ mz, grp: bGrp });

    // Main walkable causeway deck slab (flush at y=-0.015 beneath island flagstones)
    const deckGeo = new BoxGeometry(len + 2.4, 0.56, bridge.halfWidth * 2);
    const deckMesh = new Mesh(deckGeo, bridgeMat);
    deckMesh.position.set(mx, -0.295, mz);
    deckMesh.rotation.y = -angle;
    deckMesh.receiveShadow = true;
    bGrp.add(deckMesh);
    disposables.push(deckGeo);

    // Sculpted side balustrades & underside stone arch piers along the bridge span
    const segCount = Math.max(4, Math.round(len / 3.4));
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    for (let s = 1; s < segCount; s++) {
      const t = s / segCount;
      const bx = bridge.x1 + dx * t;
      const bz = bridge.z1 + dz * t;
      for (const side of [-1, 1]) {
        cliffBlocks.push({
          x: bx + px * side * (bridge.halfWidth - 0.18),
          y: 0.12,
          z: bz + pz * side * (bridge.halfWidth - 0.18),
          sx: 1.55,
          sy: 0.28,
          sz: 0.28,
          ry: -angle,
          c: s % 2 === 0 ? 0xc98232 : 0x45526e,
        });
      }
      if (s % 2 === 0) {
        cliffBlocks.push({
          x: bx,
          y: -2.5,
          z: bz,
          sx: 1.8,
          sy: 4.4,
          sz: bridge.halfWidth * 1.55,
          ry: -angle,
          c: 0x252e45,
        });
      }
    }

    // Sculpted Twin Forged-Copper Gate Pylons flanking the bridge entrance
    for (const side of [-1, 1]) {
      bridgePylons.push({
        x: bridge.gateX + px * side * (bridge.halfWidth + 0.26),
        z: bridge.gateZ + pz * side * (bridge.halfWidth + 0.26),
        ry: -angle,
      });
    }

    // Feathered Runic Forcefield Barrier Shader (replaces flat solid pink rectangle!)
    const barrierGeo = new PlaneGeometry(bridge.halfWidth * 2.02, 2.35);
    const barrierMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: {
        uTime: timeUniform,
        uPulse: { value: 0.65 },
      },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          float topFade = pow(1.0 - vUv.y, 1.45);
          float sideEdge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          float pillarGlow = smoothstep(0.18, 0.0, min(vUv.x, 1.0 - vUv.x));
          float scan = 0.55 + 0.45 * sin(vUv.y * 26.0 - uTime * 5.0);
          float lattice = smoothstep(0.75, 0.96, abs(sin((vUv.x * 8.0 + vUv.y * 4.0) * 3.14159)) + abs(sin((vUv.x * 8.0 - vUv.y * 4.0) * 3.14159)) * 0.5);
          float baseSeal = smoothstep(0.11, 0.015, vUv.y);
          vec3 col = mix(vec3(1.0, 0.16, 0.38), vec3(1.0, 0.72, 0.36), lattice * 0.52);
          col = mix(col, vec3(1.0, 0.10, 0.32), baseSeal * 0.85);
          float alpha = (topFade * sideEdge * (0.30 + 0.28 * scan + 0.35 * lattice) + pillarGlow * topFade * 0.35 + baseSeal * sideEdge * 0.62) * uPulse;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const barrierMesh = new Mesh(barrierGeo, barrierMat);
    barrierMesh.position.set(bridge.gateX, 1.16, bridge.gateZ);
    barrierMesh.rotation.y = -angle + Math.PI * 0.5;
    bGrp.add(barrierMesh);
    disposables.push(barrierGeo, barrierMat);

    // Animated Chevron Starlight Conduit Strip (replaces harsh solid white rectangle when bridge unlocks!)
    const guideGeo = new PlaneGeometry(len * 0.86, 0.82).rotateX(-Math.PI / 2);
    const guideMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      uniforms: { uTime: timeUniform },
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        precision highp float;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float crossY = abs(vUv.y - 0.5) * 2.0;
          float sideFade = pow(max(0.0, 1.0 - crossY), 1.8);
          float chevron = sin((vUv.x * 16.0 - crossY * 1.4 - uTime * 3.2) * 3.14159) * 0.5 + 0.5;
          vec3 col = mix(vec3(0.28, 0.94, 0.88), vec3(1.0, 0.88, 0.46), pow(chevron, 2.0) * 0.55);
          float alpha = endFade * sideFade * (0.18 + 0.46 * pow(chevron, 2.2));
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });
    const guideMesh = new Mesh(guideGeo, guideMat);
    guideMesh.position.set(mx, 0.022, mz);
    guideMesh.rotation.y = -angle;
    guideMesh.visible = false;
    bGrp.add(guideMesh);
    disposables.push(guideGeo, guideMat);

    bridgeBarriers.push({
      toStage: bridge.toStage,
      barrierMesh,
      barrierMat,
      guideMesh,
      guideMat,
    });
  }

  // === 2b. Build ALL 4 Sculpted 3D Extraction Portals (Batched Static Pedestals + Dynamic Energy Rings!) ===
  const portalVisuals: ExtractionPortalVisual[] = [];
  const portalObelisks: Array<{ x: number; z: number; ry: number }> = [];
  const portalBaseGeo = bakePortalPedestalGeometry();
  const portalOuterGeo = new RingGeometry(1.72, 2.02, 36).rotateX(-Math.PI / 2);
  const portalInnerGeo = new CircleGeometry(1.7, 28).rotateX(-Math.PI / 2);
  const portalProgGeo = new RingGeometry(1.12, 1.7, 36).rotateX(-Math.PI / 2);
  const portalBeamGeo = new CylinderGeometry(1.52, 2.02, 8.2, 24, 1, true);
  disposables.push(portalBaseGeo, portalOuterGeo, portalInnerGeo, portalProgGeo, portalBeamGeo);

  const voxelMat = createStylizedVoxelMaterial();
  const occVoxelMat = createStylizedVoxelMaterial({ occlusionTarget: heroOccPos });
  disposables.push(voxelMat, occVoxelMat);

  // Batch all 4 Extraction Portal Pedestals into ONE InstancedMesh (saves 11 draw calls!)
  const portalBaseInst = new InstancedMesh(portalBaseGeo, voxelMat, map.zones.length);
  portalBaseInst.frustumCulled = false;
  portalBaseInst.receiveShadow = true;
  for (let zi = 0; zi < map.zones.length; zi++) {
    const zone = map.zones[zi]!;
    const pt = zone.portal;
    dummy.position.set(pt.x, -0.02, pt.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    portalBaseInst.setMatrixAt(zi, dummy.matrix);

    // 4 Sculpted Voxel Forged-Copper Obelisks spaced comfortably outside the extraction pad rim!
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      portalObelisks.push({
        x: pt.x + Math.cos(a) * (pt.radius + 0.64),
        z: pt.z + Math.sin(a) * (pt.radius + 0.64),
        ry: -a + Math.PI * 0.5,
      });
    }

    const outerMat = new MeshBasicMaterial({
      color: 0x3df5b0,
      transparent: true,
      opacity: 0.28,
      side: DoubleSide,
      depthWrite: false,
    });
    const pGrp = zoneVisualGroups[zi]!.grp;
    const outerRing = new Mesh(portalOuterGeo, outerMat);
    outerRing.position.set(pt.x, 0.13, pt.z);
    pGrp.add(outerRing);

    const innerMat = new MeshBasicMaterial({
      color: 0x2ceaa3,
      transparent: true,
      opacity: 0.1,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const innerDisc = new Mesh(portalInnerGeo, innerMat);
    innerDisc.position.set(pt.x, 0.11, pt.z);
    pGrp.add(innerDisc);

    const progressMat = new MeshBasicMaterial({
      color: 0xffe066,
      transparent: true,
      opacity: 0.0,
      side: DoubleSide,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const progressRing = new Mesh(portalProgGeo, progressMat);
    progressRing.position.set(pt.x, 0.15, pt.z);
    progressRing.visible = false;
    pGrp.add(progressRing);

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
    pGrp.add(beamMesh);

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
  portalBaseInst.instanceMatrix.needsUpdate = true;
  group.add(portalBaseInst);
  disposables.push(portalBaseInst);

  // === 3. Unified Batched Cliffs, Bonsai, Crystals, Lanterns & Gate Pylons ===
  const unitBox = new BoxGeometry(1, 1, 1);
  const cliffMat = new MeshLambertMaterial({ color: 0xffffff });
  const cliffInst = new InstancedMesh(unitBox, cliffMat, Math.max(1, cliffBlocks.length));
  cliffInst.frustumCulled = false;
  cliffInst.castShadow = false;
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

  const cypressGeo = bakeGoldenCypressGeometry();
  const cypressInst = new InstancedMesh(cypressGeo, occVoxelMat, Math.max(1, allCypress.length));
  cypressInst.frustumCulled = false;
  cypressInst.castShadow = false;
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
  disposables.push(cypressGeo, cypressInst);

  const crystalGeo = bakeAuroraCrystalGeometry();
  const crystalInst = new InstancedMesh(crystalGeo, occVoxelMat, Math.max(1, allCrystals.length));
  crystalInst.frustumCulled = false;
  crystalInst.castShadow = false;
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
  disposables.push(crystalGeo, crystalInst);

  // Batch ALL 16 Lanterns + 16 Lantern Glow Halos into TWO InstancedMeshes (saves 15 draw calls!)
  const lanternGeo = bakeCopperLanternGeometry();
  const lanternInst = new InstancedMesh(lanternGeo, voxelMat, Math.max(1, allLanterns.length));
  lanternInst.frustumCulled = false;
  lanternInst.castShadow = false;

  const glowTex = createSoftGlowTexture();
  const lanternGlowGeo = new PlaneGeometry(2.1, 2.1);
  const lanternGlowMat = new MeshBasicMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.48,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const lanternGlowInst = new InstancedMesh(lanternGlowGeo, lanternGlowMat, Math.max(1, allLanterns.length));
  lanternGlowInst.frustumCulled = false;

  for (let i = 0; i < allLanterns.length; i++) {
    const l = allLanterns[i]!;
    dummy.position.set(l.x, 0, l.z);
    dummy.rotation.set(0, i * 0.78, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    lanternInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(l.x, 1.82, l.z);
    dummy.rotation.set(-0.68, 0, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    lanternGlowInst.setMatrixAt(i, dummy.matrix);
    lanternGlowInst.setColorAt(i, tmpColor.setHex(l.color));
  }
  lanternInst.count = allLanterns.length;
  lanternInst.instanceMatrix.needsUpdate = true;
  lanternGlowInst.count = allLanterns.length;
  lanternGlowInst.instanceMatrix.needsUpdate = true;
  if (lanternGlowInst.instanceColor) lanternGlowInst.instanceColor.needsUpdate = true;
  group.add(lanternInst, lanternGlowInst);
  disposables.push(lanternGeo, lanternInst, glowTex, lanternGlowGeo, lanternGlowMat, lanternGlowInst);

  // Sculpted Voxel Forged-Copper Portal Obelisks + Bridge Gate Pylons
  const obeliskGeo = bakePortalObeliskGeometry();
  const obeliskInst = new InstancedMesh(obeliskGeo, voxelMat, Math.max(1, portalObelisks.length));
  obeliskInst.frustumCulled = false;
  obeliskInst.castShadow = false;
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

  const pylonGeo = bakeBridgeGatePylonGeometry();
  const pylonInst = new InstancedMesh(pylonGeo, voxelMat, Math.max(1, bridgePylons.length));
  pylonInst.frustumCulled = false;
  pylonInst.castShadow = false;
  pylonInst.receiveShadow = true;
  for (let i = 0; i < bridgePylons.length; i++) {
    const py = bridgePylons[i]!;
    dummy.position.set(py.x, 0, py.z);
    dummy.rotation.set(0, py.ry, 0);
    dummy.scale.setScalar(1.0);
    dummy.updateMatrix();
    pylonInst.setMatrixAt(i, dummy.matrix);
  }
  pylonInst.count = bridgePylons.length;
  pylonInst.instanceMatrix.needsUpdate = true;
  group.add(pylonInst);
  disposables.push(pylonGeo, pylonInst);

  let lastWindowZ = 1e9;
  const syncFocusWindow = (focusZ: number): void => {
    if (Math.abs(focusZ - lastWindowZ) < 4.0) return;
    lastWindowZ = focusZ;
    const inZ = (z: number, pad = 0): boolean => z >= focusZ - 38 - pad && z <= focusZ + 24 + pad;
    for (let i = 0; i < zoneVisualGroups.length; i++) {
      zoneVisualGroups[i]!.grp.visible = inZ(zoneVisualGroups[i]!.cz, 18);
    }
    for (let i = 0; i < bridgeVisualGroups.length; i++) {
      bridgeVisualGroups[i]!.grp.visible = inZ(bridgeVisualGroups[i]!.mz, 12);
    }

    let cCnt = 0;
    for (let i = 0; i < cliffBlocks.length; i++) {
      const b = cliffBlocks[i]!;
      if (!inZ(b.z, 4)) continue;
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      cliffInst.setMatrixAt(cCnt, dummy.matrix);
      cliffInst.setColorAt(cCnt, tmpColor.setHex(b.c));
      cCnt++;
    }
    cliffInst.count = cCnt;
    cliffInst.visible = cCnt > 0;
    cliffInst.instanceMatrix.needsUpdate = true;
    if (cliffInst.instanceColor) cliffInst.instanceColor.needsUpdate = true;

    let tCnt = 0;
    for (let i = 0; i < allCypress.length; i++) {
      const b = allCypress[i]!;
      if (!inZ(b.z, 4)) continue;
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.setScalar(b.sc);
      dummy.updateMatrix();
      cypressInst.setMatrixAt(tCnt++, dummy.matrix);
    }
    cypressInst.count = tCnt;
    cypressInst.visible = tCnt > 0;
    if (tCnt > 0) cypressInst.instanceMatrix.needsUpdate = true;

    let crCnt = 0;
    for (let i = 0; i < allCrystals.length; i++) {
      const b = allCrystals[i]!;
      if (!inZ(b.z, 4)) continue;
      dummy.position.set(b.x, 0, b.z);
      dummy.rotation.set(0, b.ry, 0);
      dummy.scale.setScalar(b.sc);
      dummy.updateMatrix();
      crystalInst.setMatrixAt(crCnt++, dummy.matrix);
    }
    crystalInst.count = crCnt;
    crystalInst.visible = crCnt > 0;
    if (crCnt > 0) crystalInst.instanceMatrix.needsUpdate = true;

    let lCnt = 0;
    for (let i = 0; i < allLanterns.length; i++) {
      const l = allLanterns[i]!;
      if (!inZ(l.z, 4)) continue;
      dummy.position.set(l.x, 0, l.z);
      dummy.rotation.set(0, i * 0.78, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      lanternInst.setMatrixAt(lCnt, dummy.matrix);

      dummy.position.set(l.x, 1.82, l.z);
      dummy.rotation.set(-0.68, 0, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      lanternGlowInst.setMatrixAt(lCnt, dummy.matrix);
      lanternGlowInst.setColorAt(lCnt, tmpColor.setHex(l.color));
      lCnt++;
    }
    lanternInst.count = lCnt;
    lanternInst.visible = lCnt > 0;
    lanternGlowInst.count = lCnt;
    lanternGlowInst.visible = lCnt > 0;
    if (lCnt > 0) {
      lanternInst.instanceMatrix.needsUpdate = true;
      lanternGlowInst.instanceMatrix.needsUpdate = true;
      if (lanternGlowInst.instanceColor) lanternGlowInst.instanceColor.needsUpdate = true;
    }

    let oCnt = 0;
    for (let i = 0; i < portalObelisks.length; i++) {
      const ob = portalObelisks[i]!;
      if (!inZ(ob.z, 4)) continue;
      dummy.position.set(ob.x, 0, ob.z);
      dummy.rotation.set(0, ob.ry, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      obeliskInst.setMatrixAt(oCnt++, dummy.matrix);
    }
    obeliskInst.count = oCnt;
    obeliskInst.visible = oCnt > 0;
    if (oCnt > 0) obeliskInst.instanceMatrix.needsUpdate = true;

    let pCnt = 0;
    for (let i = 0; i < bridgePylons.length; i++) {
      const py = bridgePylons[i]!;
      if (!inZ(py.z, 4)) continue;
      dummy.position.set(py.x, 0, py.z);
      dummy.rotation.set(0, py.ry, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      pylonInst.setMatrixAt(pCnt++, dummy.matrix);
    }
    pylonInst.count = pCnt;
    pylonInst.visible = pCnt > 0;
    if (pCnt > 0) pylonInst.instanceMatrix.needsUpdate = true;
  };
  syncFocusWindow(0);

  return {
    group,
    update(
      time: number,
      unlockedStage: number,
      craters: readonly CraterMark[],
      liveMap: ArchipelagoMap,
      extractingStage: number,
      extractionProgress: number,
      focusZ = 0,
    ) {
      syncFocusWindow(focusZ);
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
          bb.barrierMat.uniforms.uPulse!.value = 0.58 + Math.sin(time * 4.8 + i) * 0.16;
        }
        const highlightGuide = unlockedStage === bb.toStage;
        bb.guideMesh.visible = highlightGuide;
      }
      for (let i = 0; i < portalVisuals.length; i++) {
        const pv = portalVisuals[i]!;
        const zone = liveMap.zones[pv.stageIndex - 1];
        const active = Boolean(zone?.portal.active);
        const channeling = active && extractingStage === pv.stageIndex && extractionProgress > 0.01;
        const isBossPortal = pv.stageIndex === 4;

        pv.outerRing.rotation.y = time * (channeling ? 3.8 : active ? 1.5 : 0.35);
        pv.outerMat.color.setHex(channeling ? 0xffe066 : isBossPortal && active ? 0xffd866 : 0x3df5b0);
        pv.outerMat.opacity = active ? 0.78 + Math.sin(time * 5.5) * 0.16 : 0.24;
        pv.innerDisc.visible = active;
        if (active) {
          pv.innerMat.opacity = 0.28 + Math.sin(time * 4.5) * 0.08;
        }

        pv.beamMesh.visible = active;
        if (active) {
          pv.beamMesh.rotation.y = time * (channeling ? 2.4 : 0.85);
          const sc = channeling ? 1.0 + extractionProgress * 0.24 : 1.0;
          pv.beamMesh.scale.set(sc, 1, sc);
          (pv.beamMat.uniforms.uColor!.value as Color).setHex(
            channeling ? 0xffe066 : isBossPortal ? 0xffd866 : 0x3df5b0,
          );
          pv.beamMat.uniforms.uIntensity!.value = channeling
            ? 0.58 + extractionProgress * 0.32
            : 0.38 + Math.sin(time * 4.0) * 0.06;
        }

        pv.progressRing.visible = channeling;
        if (channeling) {
          const progScale = 0.3 + extractionProgress * 0.92;
          pv.progressRing.scale.set(progScale, 1, progScale);
          pv.progressMat.opacity = 0.88;
        }
      }
      lanternGlowMat.opacity = 0.44 + Math.sin(time * 3.1) * 0.06;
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
  moss: number;
} {
  if (theme === 'kiln_bombs') {
    return {
      stoneA: 0xd6b092,
      stoneB: 0xad7e62,
      metal: 0xeb7834,
      center: 0x5c3e3a,
      rim: 0xc48e6e,
      moss: 0x7c4832,
    };
  }
  if (theme === 'cliff_gauntlet') {
    return {
      stoneA: 0xb6c8da,
      stoneB: 0x869db5,
      metal: 0x4df0e6,
      center: 0x3b4e68,
      rim: 0x9cb2c9,
      moss: 0x2c6e78,
    };
  }
  if (theme === 'boss_sanctum') {
    return {
      stoneA: 0x5d5058,
      stoneB: 0x3f353f,
      metal: 0xf5b248,
      center: 0x261d2b,
      rim: 0x6e5862,
      moss: 0x6b283c,
    };
  }
  return {
    stoneA: 0xdad1be,
    stoneB: 0xb9ac95,
    metal: 0xd48d36,
    center: 0x48566e,
    rim: 0xcbc2ae,
    moss: 0x4d7c5a,
  };
}

function bakePortalPedestalGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(14, 2, 14);
  // Octagonal dark slate-obsidian stepped platform + forged-gold astrolabe trim + glowing jade runes!
  b.cylinderY(6.5, 6.5, 6.4, 0, 0, 0x263046);
  b.cylinderY(6.5, 6.5, 5.7, 1, 1, 0xd49238);
  b.cylinderY(6.5, 6.5, 4.8, 1, 1, 0x1d2638);
  b.cylinderY(6.5, 6.5, 2.8, 1, 1, 0x325868);
  b.cylinderY(6.5, 6.5, 1.9, 1, 1, 0x182234);
  // 4 cardinal jade rune inlays
  b.box(6, 1, 1, 7, 1, 2, 0x3df5b0, 0.75);
  b.box(6, 1, 11, 7, 1, 12, 0x3df5b0, 0.75);
  b.box(1, 1, 6, 2, 1, 7, 0x3df5b0, 0.75);
  b.box(11, 1, 6, 12, 1, 7, 0x3df5b0, 0.75);
  return b.bake(0.38);
}

function bakePortalObeliskGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 18, 8);
  // Stepped dark basalt plinth
  b.box(1, 0, 1, 6, 1, 6, 0x252e44);
  b.box(2, 2, 2, 5, 3, 5, 0x364360);
  // Forged antique-bronze fluted shaft + ivory porcelain inlays
  b.box(2, 4, 2, 5, 10, 5, 0xa86c2c);
  b.box(3, 5, 2, 4, 9, 5, 0xeae3d4);
  b.box(2, 5, 3, 5, 9, 4, 0xeae3d4);
  // Gold lotus crown cradle + selective-emissive emerald jade beacon crystal
  b.box(1, 11, 1, 6, 11, 6, 0xe09b3d);
  b.box(2, 12, 2, 5, 15, 5, 0x2ceaa3, 0.85);
  b.box(3, 13, 3, 4, 16, 4, 0xb8fff0, 1.0);
  b.box(3, 17, 3, 4, 17, 4, 0xf5c676, 0.5);
  return b.bake(0.11);
}

function bakeBridgeGatePylonGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 22, 8);
  b.box(0, 0, 0, 7, 2, 7, 0x252e44);
  b.box(1, 3, 1, 6, 5, 6, 0x394663);
  b.box(2, 6, 2, 5, 15, 5, 0xdfd7c6);
  b.box(1, 9, 1, 6, 10, 6, 0xc98232);
  b.box(1, 15, 1, 6, 16, 6, 0xe09b3d);
  // Glowing star-lantern crown atop each gate pylon
  b.box(2, 17, 2, 5, 19, 5, 0xffd266, 0.95);
  b.box(1, 20, 1, 6, 20, 6, 0x252e44);
  b.box(3, 21, 3, 4, 21, 4, 0xf5c676);
  return b.bake(0.125);
}

function buildOctagonTerraceGeometry(zone: IslandZone): BufferGeometry {
  const sectors = 32;
  const positions: number[] = [zone.cx, 0, zone.cz];
  const indices: number[] = [];

  for (let s = 0; s < sectors; s++) {
    const a = (s / sectors) * Math.PI * 2;
    const rad = octagonRadiusAt(zone.radius, a);
    const x = zone.cx + Math.cos(a) * rad;
    const z = zone.cz + Math.sin(a) * rad;
    positions.push(x, 0, z);
  }

  for (let s = 0; s < sectors; s++) {
    const next = (s + 1) % sectors;
    indices.push(0, 1 + next, 1 + s);
  }

  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function bakeGoldenCypressGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 15, 12);
  // Mossy stone planter root base + gnarled trunk
  b.cylinderY(5.5, 5.5, 2.4, 0, 1, 0x4d7358);
  b.box(4, 1, 4, 7, 3, 7, 0x523728);
  b.box(5, 4, 5, 6, 7, 6, 0x634330);
  b.box(4, 5, 5, 5, 6, 6, 0x634330);
  b.box(6, 6, 5, 7, 7, 6, 0x634330);
  // Lush layered cloud-pruned bonsai canopy (warm autumn gold + sunlit amber + glowing blossom tips)
  b.ellipsoid(5.5, 8.0, 5.5, 4.3, 1.7, 4.2, 0xc4742c);
  b.ellipsoid(3.8, 9.0, 5.0, 3.0, 1.5, 2.9, 0xdc9538);
  b.ellipsoid(7.2, 9.6, 6.0, 3.1, 1.5, 3.0, 0xebae46);
  b.ellipsoid(5.4, 11.4, 5.4, 2.7, 1.6, 2.6, 0xf5c85c);
  b.ellipsoid(5.5, 13.0, 5.5, 1.6, 1.1, 1.6, 0xffe694, 0.25);
  return b.bake(0.192);
}

function bakeAuroraCrystalGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 18, 12);
  // Dark obsidian-basalt rock bed (grounds the crystal cluster with high contrast!)
  b.cylinderY(5.5, 5.5, 4.2, 0, 2, 0x263046);
  b.box(2, 1, 3, 8, 3, 8, 0x323f59);
  // Primary tall faceted jade-aurora prism spire (selective emissive!)
  b.box(4, 3, 4, 7, 13, 7, 0x28d8a8, 0.55);
  b.box(5, 14, 5, 6, 16, 6, 0xa8fff4, 0.95);
  // Flanking angled cyan & aquamarine crystal shards
  b.box(2, 3, 5, 3, 9, 7, 0x3ce0e6, 0.65);
  b.box(8, 3, 4, 9, 10, 6, 0x2cb8c8, 0.5);
  b.box(5, 3, 8, 7, 8, 9, 0x7efce8, 0.75);
  return b.bake(0.13);
}

function bakeCopperLanternGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 18, 8);
  // Stepped dark iron plinth & slender bronze post
  b.box(1, 0, 1, 6, 1, 6, 0x252d42);
  b.box(2, 2, 2, 5, 3, 5, 0x343f59);
  b.box(3, 4, 3, 4, 10, 4, 0x2b344a);
  b.box(2, 7, 2, 5, 7, 5, 0xc98232);
  // Ornate brass lantern cradle + glowing warm amber star-flame!
  b.box(1, 11, 1, 6, 11, 6, 0xd98f38);
  b.box(2, 12, 2, 5, 14, 5, 0xffe27a, 1.0);
  // Curved pagoda roof cap + golden finial
  b.box(0, 15, 0, 7, 15, 7, 0x252d42);
  b.box(2, 16, 2, 5, 16, 5, 0x36425e);
  b.box(3, 17, 3, 4, 17, 4, 0xf5c676, 0.45);
  return b.bake(0.125);
}
