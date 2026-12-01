import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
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
  type ChapterId,
  type CraterMark,
  type ExtractionPortalSpec,
  type GlazeFusePulse,
  type IslandTheme,
  type IslandZone,
  type WindLaneState,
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
    focusX?: number,
    focusZ?: number,
    descentProgress?: number,
    glazePulses?: readonly GlazeFusePulse[],
    windStates?: readonly WindLaneState[],
    extractingZoneId?: number,
  ): void;
  dispose(): void;
}

interface BridgeBarrierVisual {
  bridgeIndex: number;
  len: number;
  halfWidth: number;
  angle: number;
  mx: number;
  mz: number;
  gateX: number;
  gateZ: number;
  guideColorHex: number;
  isSideVault: boolean;
}

interface ExtractionPortalVisual {
  zoneIdx: number;
  stageIndex: number;
  kind: 'extract' | 'descent';
  x: number;
  z: number;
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
    const pal = getThemePalette(zone.theme, map.chapter);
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
    mat.customProgramCacheKey = () => `aurora-arch-terrace-v4-${map.chapter}-${zone.stageIndex}-${zone.theme}`;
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

  // Accumulate all cliff blocks, bonsais, lanterns, portal parts across ALL diamond islands + bridges!
  const cliffBlocks: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; c: number }> = [];
  const allCypress: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allCrystals: Array<{ x: number; z: number; sc: number; ry: number }> = [];
  const allLanterns: Array<{ x: number; z: number; color: number }> = [];
  const bridgePylons: Array<{ zoneIdx: number; x: number; z: number; ry: number }> = [];
  const routeSignposts: Array<{
    zoneIdx: number;
    routeKind: 'weapon' | 'treasure';
    x: number;
    z: number;
    ry: number;
  }> = [];

  const basaltUpper = [0x2c3650, 0x35415e, 0x3f4d6b];
  const basaltDeep = [0x1c2336, 0x222b42, 0x171d2e];

  // === 1. Build ALL Diamond & Side-Vault Island Geometries ===
  const zoneVisualGroups: Array<{ cx: number; cz: number; radius: number; grp: Group }> = [];
  for (const zone of map.zones) {
    const zGrp = new Group();
    group.add(zGrp);
    zoneVisualGroups.push({ cx: zone.cx, cz: zone.cz, radius: zone.radius, grp: zGrp });
    const pal = getThemePalette(zone.theme, map.chapter);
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
      ringRimGeo.translate(zone.cx, 0.03, zone.cz);
      const sunkenGeo = new RingGeometry(zone.holeRadius * 0.48, zone.holeRadius * 0.56, 36).rotateX(-Math.PI / 2);
      sunkenGeo.translate(zone.cx, -3.6, zone.cz);
      const rp1 = ringRimGeo.getAttribute('position') as BufferAttribute;
      const rp2 = sunkenGeo.getAttribute('position') as BufferAttribute;
      const ri1 = ringRimGeo.getIndex()!;
      const ri2 = sunkenGeo.getIndex()!;
      const rPos = new Float32Array((rp1.count + rp2.count) * 3);
      const rCol = new Float32Array((rp1.count + rp2.count) * 3);
      rPos.set(rp1.array as Float32Array, 0);
      rPos.set(rp2.array as Float32Array, rp1.count * 3);
      for (let vi = 0; vi < rp1.count; vi++) {
        rCol[vi * 3] = 0.3 * 0.62;
        rCol[vi * 3 + 1] = 0.94 * 0.62;
        rCol[vi * 3 + 2] = 0.9 * 0.62;
      }
      for (let vi = 0; vi < rp2.count; vi++) {
        const off = (rp1.count + vi) * 3;
        rCol[off] = 0.36 * 0.34;
        rCol[off + 1] = 0.91 * 0.34;
        rCol[off + 2] = 1.0 * 0.34;
      }
      const rIdx = new Uint16Array(ri1.count + ri2.count);
      rIdx.set(ri1.array as Uint16Array, 0);
      for (let ki = 0; ki < ri2.count; ki++) rIdx[ri1.count + ki] = (ri2.array as Uint16Array)[ki]! + rp1.count;
      ringRimGeo.dispose();
      sunkenGeo.dispose();
      const ringGlowGeo = new BufferGeometry();
      ringGlowGeo.setAttribute('position', new BufferAttribute(rPos, 3));
      ringGlowGeo.setAttribute('color', new BufferAttribute(rCol, 3));
      ringGlowGeo.setIndex(new BufferAttribute(rIdx, 1));
      const ringGlowMat = new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 1.0,
        side: DoubleSide,
        blending: AdditiveBlending,
        depthWrite: false,
      });
      const ringGlowMesh = new Mesh(ringGlowGeo, ringGlowMat);
      zGrp.add(ringGlowMesh);
      disposables.push(ringGlowGeo, ringGlowMat);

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

  // === 2. Build ALL Sculpted Flagstone & Bronze Causeway Bridges + Batched Rune Barriers & Chevron Guides! ===
  const bridgeBarriers: BridgeBarrierVisual[] = [];
  const bridgeMat = new MeshLambertMaterial({ color: 0xffffff });
  bridgeMat.customProgramCacheKey = () => 'aurora-causeway-bridge-v4';
  bridgeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec3 aLocalPos;
        varying vec3 vLocalPos;
        varying vec3 vBridgeWorld;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLocalPos = aLocalPos;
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

  const bridgeVisualGroups: Array<{
    bridgeIndex: number;
    mx: number;
    mz: number;
    isSideVault: boolean;
    grp: Group;
  }> = [];
  const mainDeckGeos: BufferGeometry[] = [];

  for (let bi = 0; bi < map.bridges.length; bi++) {
    const bridge = map.bridges[bi]!;
    const isSideVault = bridge.routeKind === 'side_vault';
    const dx = bridge.x2 - bridge.x1;
    const dz = bridge.z2 - bridge.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dz, dx);
    const mx = (bridge.x1 + bridge.x2) * 0.5;
    const mz = (bridge.z1 + bridge.z2) * 0.5;
    const bGrp = new Group();
    if (isSideVault && !bridge.unlocked) {
      bGrp.position.y = -6.2;
      bGrp.visible = false;
    }
    group.add(bGrp);
    bridgeVisualGroups.push({ bridgeIndex: bi, mx, mz, isSideVault, grp: bGrp });

    // Main walkable causeway deck slab (merged into 1 static mesh for all main bridges -> saves 3-5 DCs!)
    const deckGeo = new BoxGeometry(len + 2.4, 0.56, bridge.halfWidth * 2);
    const rawPos = deckGeo.getAttribute('position') as BufferAttribute;
    deckGeo.setAttribute('aLocalPos', new BufferAttribute(new Float32Array(rawPos.array as Float32Array), 3));
    if (isSideVault) {
      const deckMesh = new Mesh(deckGeo, bridgeMat);
      deckMesh.position.set(mx, -0.295, mz);
      deckMesh.rotation.y = -angle;
      deckMesh.receiveShadow = true;
      bGrp.add(deckMesh);
      disposables.push(deckGeo);
    } else {
      deckGeo.rotateY(-angle);
      deckGeo.translate(mx, -0.295, mz);
      mainDeckGeos.push(deckGeo);
    }

    // Sculpted side balustrades & underside stone arch piers along main bridge spans
    const segCount = Math.max(4, Math.round(len / 3.4));
    const ux = dx / len;
    const uz = dz / len;
    const px = -uz;
    const pz = ux;
    if (!isSideVault) {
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
    }

    // Sculpted Twin Forged-Copper Gate Pylons flanking the bridge entrance
    const pylonX = isSideVault ? bridge.x1 : bridge.gateX;
    const pylonZ = isSideVault ? bridge.z1 : bridge.gateZ;
    for (const side of [-1, 1]) {
      bridgePylons.push({
        zoneIdx: bridge.fromZoneId,
        x: pylonX + px * side * (bridge.halfWidth + 0.26),
        z: pylonZ + pz * side * (bridge.halfWidth + 0.26),
        ry: -angle,
      });
    }

    // Distinct 3D Bridgehead Route Signpost (Sword-Gun Armory vs Gilded Amphora Treasure, merged into fromZone -> 0 DC!)
    if (bridge.routeKind === 'weapon' || bridge.routeKind === 'treasure') {
      const signSide = bridge.routeKind === 'weapon' ? -1 : 1;
      routeSignposts.push({
        zoneIdx: bridge.fromZoneId,
        routeKind: bridge.routeKind,
        x: bridge.x1 - ux * 1.15 + px * signSide * (bridge.halfWidth + 1.25),
        z: bridge.z1 - uz * 1.15 + pz * signSide * (bridge.halfWidth + 1.25),
        ry: -angle + Math.PI * 0.5,
      });
    }

    const guideColorHex =
      bridge.routeKind === 'weapon'
        ? 0x4df0e6
        : bridge.routeKind === 'treasure'
          ? 0xffc44d
          : bridge.routeKind === 'side_vault'
            ? 0xd896ff
            : 0x3df5b0;

    bridgeBarriers.push({
      bridgeIndex: bi,
      len,
      halfWidth: bridge.halfWidth,
      angle,
      mx,
      mz,
      gateX: bridge.gateX,
      gateZ: bridge.gateZ,
      guideColorHex,
      isSideVault,
    });
  }

  if (mainDeckGeos.length > 0) {
    let totalV = 0;
    let totalI = 0;
    for (let i = 0; i < mainDeckGeos.length; i++) {
      totalV += mainDeckGeos[i]!.getAttribute('position').count;
      totalI += mainDeckGeos[i]!.getIndex()!.count;
    }
    const mPos = new Float32Array(totalV * 3);
    const mNrm = new Float32Array(totalV * 3);
    const mLoc = new Float32Array(totalV * 3);
    const mIdx = new Uint16Array(totalI);
    let vOff = 0;
    let iOff = 0;
    for (let i = 0; i < mainDeckGeos.length; i++) {
      const g = mainDeckGeos[i]!;
      const pa = g.getAttribute('position') as BufferAttribute;
      const na = g.getAttribute('normal') as BufferAttribute;
      const la = g.getAttribute('aLocalPos') as BufferAttribute;
      const ia = g.getIndex()!;
      mPos.set(pa.array as Float32Array, vOff * 3);
      mNrm.set(na.array as Float32Array, vOff * 3);
      mLoc.set(la.array as Float32Array, vOff * 3);
      for (let k = 0; k < ia.count; k++) {
        mIdx[iOff + k] = (ia.array as Uint16Array)[k]! + vOff;
      }
      vOff += pa.count;
      iOff += ia.count;
      g.dispose();
    }
    const mergedDeckGeo = new BufferGeometry();
    mergedDeckGeo.setAttribute('position', new BufferAttribute(mPos, 3));
    mergedDeckGeo.setAttribute('normal', new BufferAttribute(mNrm, 3));
    mergedDeckGeo.setAttribute('aLocalPos', new BufferAttribute(mLoc, 3));
    mergedDeckGeo.setIndex(new BufferAttribute(mIdx, 1));
    const mergedDeckMesh = new Mesh(mergedDeckGeo, bridgeMat);
    mergedDeckMesh.receiveShadow = true;
    group.add(mergedDeckMesh);
    disposables.push(mergedDeckGeo);
  }

  // Batched Runic Forcefield Barriers (1 InstancedMesh across all bridges -> max 1 DC!)
  const sharedBarrierGeo = new PlaneGeometry(1.0, 2.35);
  const sharedBarrierMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: timeUniform },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mvPos;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float pulse = 0.58 + 0.16 * sin(uTime * 4.8);
        float topFade = pow(1.0 - vUv.y, 1.45);
        float sideEdge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float pillarGlow = smoothstep(0.18, 0.0, min(vUv.x, 1.0 - vUv.x));
        float scan = 0.55 + 0.45 * sin(vUv.y * 26.0 - uTime * 5.0);
        float lattice = smoothstep(0.75, 0.96, abs(sin((vUv.x * 8.0 + vUv.y * 4.0) * 3.14159)) + abs(sin((vUv.x * 8.0 - vUv.y * 4.0) * 3.14159)) * 0.5);
        float baseSeal = smoothstep(0.11, 0.015, vUv.y);
        vec3 col = mix(vec3(1.0, 0.16, 0.38), vec3(1.0, 0.72, 0.36), lattice * 0.52);
        col = mix(col, vec3(1.0, 0.10, 0.32), baseSeal * 0.85);
        float alpha = (topFade * sideEdge * (0.30 + 0.28 * scan + 0.35 * lattice) + pillarGlow * topFade * 0.35 + baseSeal * sideEdge * 0.62) * pulse;
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const bridgeBarrierInst = new InstancedMesh(sharedBarrierGeo, sharedBarrierMat, Math.max(1, map.bridges.length));
  bridgeBarrierInst.frustumCulled = false;
  bridgeBarrierInst.count = 0;
  bridgeBarrierInst.visible = false;
  bridgeBarrierInst.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(bridgeBarrierInst);
  disposables.push(sharedBarrierGeo, sharedBarrierMat, bridgeBarrierInst);

  // Batched Chevron Starlight Conduit Strips (1 InstancedMesh across all unlocked bridges -> max 1 DC!)
  const sharedGuideGeo = new PlaneGeometry(1.0, 0.82).rotateX(-Math.PI / 2);
  const sharedGuideMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: timeUniform },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        vUv = uv;
        vTint = vec3(0.3, 0.94, 0.9);
        #ifdef USE_INSTANCING_COLOR
          vTint = instanceColor;
        #endif
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mvPos;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vTint;
      void main() {
        float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float crossY = abs(vUv.y - 0.5) * 2.0;
        float sideFade = pow(max(0.0, 1.0 - crossY), 1.8);
        float chevron = sin((vUv.x * 16.0 - crossY * 1.4 - uTime * 3.2) * 3.14159) * 0.5 + 0.5;
        vec3 col = mix(vTint, vec3(1.0, 0.94, 0.72), pow(chevron, 2.0) * 0.45);
        float alpha = endFade * sideFade * (0.20 + 0.48 * pow(chevron, 2.2));
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  const bridgeGuideInst = new InstancedMesh(sharedGuideGeo, sharedGuideMat, Math.max(1, map.bridges.length));
  bridgeGuideInst.frustumCulled = false;
  bridgeGuideInst.count = 0;
  bridgeGuideInst.visible = false;
  bridgeGuideInst.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < Math.max(1, map.bridges.length); i++) {
    bridgeGuideInst.setColorAt(i, tmpColor.setHex(0xffffff));
  }
  group.add(bridgeGuideInst);
  disposables.push(sharedGuideGeo, sharedGuideMat, bridgeGuideInst);

  // === 2b. Build Sculpted 3D Extraction & Abyss-Descent Portals (Batched into 2 InstancedMeshes -> 0 DC when inactive!) ===
  const portalVisuals: ExtractionPortalVisual[] = [];
  const portalObelisks: Array<{ x: number; z: number; ry: number; c: number }> = [];
  const portalEntries: Array<{
    zoneIdx: number;
    stageIndex: number;
    kind: 'extract' | 'descent';
    spec: ExtractionPortalSpec;
  }> = [];

  for (let zi = 0; zi < map.zones.length; zi++) {
    const zone = map.zones[zi]!;
    if (zone.portal.enabled) {
      portalEntries.push({ zoneIdx: zi, stageIndex: zone.stageIndex, kind: 'extract', spec: zone.portal });
    }
    if (zone.descentPortal && zone.descentPortal.enabled) {
      portalEntries.push({ zoneIdx: zi, stageIndex: zone.stageIndex, kind: 'descent', spec: zone.descentPortal });
    }
  }

  const portalBaseGeo = bakePortalPedestalGeometry();
  const portalRingGeo = new RingGeometry(0.84, 1.0, 36).rotateX(-Math.PI / 2);
  const portalBeamGeo = new CylinderGeometry(1.52, 2.02, 8.2, 24, 1, true);
  disposables.push(portalBaseGeo, portalRingGeo, portalBeamGeo);

  const voxelMat = createStylizedVoxelMaterial();
  const occVoxelMat = createStylizedVoxelMaterial({ occlusionTarget: heroOccPos });
  disposables.push(voxelMat, occVoxelMat);

  const portalBaseInst = new InstancedMesh(portalBaseGeo, voxelMat, Math.max(1, portalEntries.length));
  portalBaseInst.frustumCulled = false;
  for (let pi = 0; pi < portalEntries.length; pi++) {
    const entry = portalEntries[pi]!;
    const pt = entry.spec;
    const isDescent = entry.kind === 'descent';
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI * 0.25;
      portalObelisks.push({
        x: pt.x + Math.cos(a) * (pt.radius + 0.64),
        z: pt.z + Math.sin(a) * (pt.radius + 0.64),
        ry: -a + Math.PI * 0.5,
        c: isDescent ? 0xff5474 : 0xffffff,
      });
    }
    portalVisuals.push({
      zoneIdx: entry.zoneIdx,
      stageIndex: entry.stageIndex,
      kind: entry.kind,
      x: pt.x,
      z: pt.z,
    });
  }
  portalBaseInst.count = 0;
  portalBaseInst.visible = false;

  const portalRingMat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.85,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const portalRingInst = new InstancedMesh(portalRingGeo, portalRingMat, Math.max(2, portalEntries.length * 3));
  portalRingInst.frustumCulled = false;
  portalRingInst.count = 0;
  portalRingInst.visible = false;
  portalRingInst.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < Math.max(2, portalEntries.length * 3); i++) {
    portalRingInst.setColorAt(i, tmpColor.setHex(0xffffff));
  }
  group.add(portalRingInst);

  const portalBeamMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: timeUniform },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vCol;
      void main() {
        vUv = uv;
        vCol = vec3(0.24, 0.96, 0.69);
        #ifdef USE_INSTANCING_COLOR
          vCol = instanceColor;
        #endif
        vec4 mvPos = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          mvPos = instanceMatrix * mvPos;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * mvPos;
      }`,
    fragmentShader: `
      precision highp float;
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vCol;
      void main() {
        float bottomFade = smoothstep(0.0, 0.14, vUv.y);
        float topFade = pow(1.0 - vUv.y, 1.85);
        float streak1 = sin(vUv.x * 25.1327 + vUv.y * 5.0 - uTime * 3.6) * 0.5 + 0.5;
        float streak2 = sin(vUv.x * 50.2655 - vUv.y * 8.0 - uTime * 5.2) * 0.5 + 0.5;
        float rib = 0.42 + 0.40 * pow(streak1, 2.0) + 0.25 * pow(streak2, 3.0);
        float alpha = bottomFade * topFade * rib * 0.52;
        gl_FragColor = vec4(vCol * (0.95 + 0.4 * (1.0 - vUv.y)), alpha);
      }`,
  });
  const portalBeamInst = new InstancedMesh(portalBeamGeo, portalBeamMat, Math.max(1, portalEntries.length));
  portalBeamInst.frustumCulled = false;
  portalBeamInst.count = 0;
  portalBeamInst.visible = false;
  portalBeamInst.instanceMatrix.setUsage(DynamicDrawUsage);
  for (let i = 0; i < Math.max(1, portalEntries.length); i++) {
    portalBeamInst.setColorAt(i, tmpColor.setHex(0xffffff));
  }
  group.add(portalBeamInst);
  disposables.push(portalRingMat, portalRingInst, portalBeamMat, portalBeamInst, portalBaseInst);
  portalBaseInst.instanceMatrix.needsUpdate = true;
  if (portalBaseInst.instanceColor) portalBaseInst.instanceColor.needsUpdate = true;
  group.add(portalBaseInst);
  disposables.push(portalBaseInst);

  // Physical Forged-Bronze Rune Portcullis Gate for Sealed Unchosen Sibling Bridges (0 DC when count === 0!)
  const sealedGateGeo = bakeBronzeSealPortcullisGeometry();
  const sealedGateInst = new InstancedMesh(sealedGateGeo, voxelMat, Math.max(1, map.bridges.length));
  sealedGateInst.frustumCulled = false;
  sealedGateInst.count = 0;
  sealedGateInst.visible = false;
  group.add(sealedGateInst);
  disposables.push(sealedGateGeo, sealedGateInst);

  // === 2c. Batched Chapter-Specific Arena Hazards (At most 1-2 InstancedMeshes for the active chapter!) ===
  // Ch 2: Glaze Fuse Channels + Live Traveling Fire Pulses
  const fuseSegments: Array<{ x: number; z: number; ry: number; scZ: number }> = [];
  let fuseChannelInst: InstancedMesh | null = null;
  let fusePulseInst: InstancedMesh | null = null;
  if (map.glazeFuses.length > 0) {
    for (let i = 0; i < map.glazeFuses.length; i++) {
      const link = map.glazeFuses[i]!;
      const dx = link.x2 - link.x1;
      const dz = link.z2 - link.z1;
      const dist = Math.hypot(dx, dz);
      const count = Math.max(2, Math.round(dist / 1.15));
      const ry = Math.atan2(dx, dz);
      const stepLen = dist / count;
      for (let s = 0; s < count; s++) {
        const t = (s + 0.5) / count;
        fuseSegments.push({
          x: link.x1 + dx * t,
          z: link.z1 + dz * t,
          ry,
          scZ: stepLen / 1.15,
        });
      }
    }
    const fuseSegGeo = bakeGlazeChannelSegmentGeometry();
    fuseChannelInst = new InstancedMesh(fuseSegGeo, voxelMat, Math.max(1, fuseSegments.length));
    fuseChannelInst.frustumCulled = false;
    group.add(fuseChannelInst);

    const fusePulseGeo = bakeGlazePulseOrbGeometry();
    fusePulseInst = new InstancedMesh(fusePulseGeo, voxelMat, 16);
    fusePulseInst.frustumCulled = false;
    fusePulseInst.count = 0;
    fusePulseInst.visible = false;
    group.add(fusePulseInst);
    disposables.push(fuseSegGeo, fuseChannelInst, fusePulseGeo, fusePulseInst);
  }

  // Ch 3: Wind Lane Directional Vane Chevrons
  let windChevronInst: InstancedMesh | null = null;
  const chevronsPerLane = 6;
  if (map.windLanes.length > 0) {
    const windChevGeo = bakeWindChevronGeometry();
    windChevronInst = new InstancedMesh(
      windChevGeo,
      voxelMat,
      Math.max(1, map.windLanes.length * chevronsPerLane),
    );
    windChevronInst.frustumCulled = false;
    group.add(windChevronInst);
    disposables.push(windChevGeo, windChevronInst);
  }

  // Ch 4: Angled Prism Mirror Panels
  let mirrorPanelInst: InstancedMesh | null = null;
  if (map.mirrorPanels.length > 0) {
    const mirrorGeo = bakeMirrorPanelGeometry();
    mirrorPanelInst = new InstancedMesh(mirrorGeo, voxelMat, Math.max(1, map.mirrorPanels.length));
    mirrorPanelInst.frustumCulled = false;
    mirrorPanelInst.castShadow = true;
    mirrorPanelInst.receiveShadow = true;
    for (let i = 0; i < map.mirrorPanels.length; i++) {
      const mp = map.mirrorPanels[i]!;
      dummy.position.set(mp.x, 0, mp.z);
      dummy.rotation.set(0, Math.atan2(mp.normalX, mp.normalZ), 0);
      dummy.scale.set(mp.halfWidth / 1.75, 1.0, 1.0);
      dummy.updateMatrix();
      mirrorPanelInst.setMatrixAt(i, dummy.matrix);
    }
    mirrorPanelInst.count = map.mirrorPanels.length;
    mirrorPanelInst.instanceMatrix.needsUpdate = true;
    group.add(mirrorPanelInst);
    disposables.push(mirrorGeo, mirrorPanelInst);
  }

  // Ch 5: Celestial Balance Counterweight Plates
  let balancePlateInst: InstancedMesh | null = null;
  if (map.balancePlates.length > 0) {
    const plateGeo = bakeBalancePlateGeometry();
    balancePlateInst = new InstancedMesh(plateGeo, voxelMat, Math.max(1, map.balancePlates.length));
    balancePlateInst.frustumCulled = false;
    balancePlateInst.receiveShadow = true;
    for (let i = 0; i < map.balancePlates.length; i++) {
      const bp = map.balancePlates[i]!;
      dummy.position.set(bp.x, 0, bp.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(bp.radius / 2.45);
      dummy.updateMatrix();
      balancePlateInst.setMatrixAt(i, dummy.matrix);
      balancePlateInst.setColorAt(i, tmpColor.setHex(0xffffff));
    }
    balancePlateInst.count = map.balancePlates.length;
    balancePlateInst.instanceMatrix.needsUpdate = true;
    if (balancePlateInst.instanceColor) balancePlateInst.instanceColor.needsUpdate = true;
    group.add(balancePlateInst);
    disposables.push(plateGeo, balancePlateInst);
  }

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

  const bakeMergedVoxelPlacements = (
    items: ReadonlyArray<{ geo: BufferGeometry; x: number; y: number; z: number; ry: number; sc: number; tint?: number }>,
  ): BufferGeometry | null => {
    if (items.length === 0) return null;
    let totalV = 0;
    let totalI = 0;
    for (let i = 0; i < items.length; i++) {
      const g = items[i]!.geo;
      totalV += g.getAttribute('position').count;
      totalI += g.getIndex()!.count;
    }
    const pos = new Float32Array(totalV * 3);
    const norm = new Float32Array(totalV * 3);
    const col = new Float32Array(totalV * 3);
    const uv = new Float32Array(totalV * 2);
    const ao = new Float32Array(totalV);
    const em = new Float32Array(totalV);
    const idx = totalV > 65535 ? new Uint32Array(totalI) : new Uint16Array(totalI);
    let vOff = 0;
    let iOff = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i]!;
      const g = it.geo;
      const pa = g.getAttribute('position') as BufferAttribute;
      const na = g.getAttribute('normal') as BufferAttribute;
      const ca = g.getAttribute('color') as BufferAttribute;
      const ua = g.getAttribute('uv') as BufferAttribute;
      const aa = g.getAttribute('aAo') as BufferAttribute;
      const ea = g.getAttribute('aEmissive') as BufferAttribute;
      const ia = g.getIndex()!;
      const cosR = Math.cos(it.ry);
      const sinR = Math.sin(it.ry);
      tmpColor.setHex(it.tint ?? 0xffffff);
      const tr = tmpColor.r;
      const tg = tmpColor.g;
      const tb = tmpColor.b;
      const pArr = pa.array as Float32Array;
      const nArr = na.array as Float32Array;
      const cArr = ca.array as Float32Array;
      for (let v = 0; v < pa.count; v++) {
        const vx = pArr[v * 3]! * it.sc;
        const vy = pArr[v * 3 + 1]! * it.sc;
        const vz = pArr[v * 3 + 2]! * it.sc;
        const dv = (vOff + v) * 3;
        pos[dv] = it.x + vx * cosR + vz * sinR;
        pos[dv + 1] = it.y + vy;
        pos[dv + 2] = it.z - vx * sinR + vz * cosR;
        const nx = nArr[v * 3]!;
        const ny = nArr[v * 3 + 1]!;
        const nz = nArr[v * 3 + 2]!;
        norm[dv] = nx * cosR + nz * sinR;
        norm[dv + 1] = ny;
        norm[dv + 2] = -nx * sinR + nz * cosR;
        col[dv] = cArr[v * 3]! * tr;
        col[dv + 1] = cArr[v * 3 + 1]! * tg;
        col[dv + 2] = cArr[v * 3 + 2]! * tb;
      }
      uv.set(ua.array as Float32Array, vOff * 2);
      ao.set(aa.array as Float32Array, vOff);
      em.set(ea.array as Float32Array, vOff);
      const iArr = ia.array as Uint16Array | Uint32Array;
      for (let k = 0; k < ia.count; k++) {
        idx[iOff + k] = iArr[k]! + vOff;
      }
      vOff += pa.count;
      iOff += ia.count;
    }
    const merged = new BufferGeometry();
    merged.setAttribute('position', new BufferAttribute(pos, 3));
    merged.setAttribute('normal', new BufferAttribute(norm, 3));
    merged.setAttribute('color', new BufferAttribute(col, 3));
    merged.setAttribute('uv', new BufferAttribute(uv, 2));
    merged.setAttribute('aAo', new BufferAttribute(ao, 1));
    merged.setAttribute('aEmissive', new BufferAttribute(em, 1));
    merged.setIndex(new BufferAttribute(idx, 1));
    return merged;
  };

  const nearestZoneIndex = (x: number, z: number): number => {
    let best = 0;
    let bestDist = Infinity;
    for (let zi = 0; zi < zoneVisualGroups.length; zi++) {
      const zg = zoneVisualGroups[zi]!;
      const d = Math.hypot(zg.cx - x, zg.cz - z);
      if (d < bestDist) {
        bestDist = d;
        best = zi;
      }
    }
    return best;
  };

  const cypressGeo = bakeGoldenCypressGeometry();
  const crystalGeo = bakeAuroraCrystalGeometry();
  const lanternGeo = bakeCopperLanternGeometry();
  const obeliskGeo = bakePortalObeliskGeometry();
  const pylonGeo = bakeBridgeGatePylonGeometry();
  const weaponSignGeo = bakeWeaponSignpostGeometry();
  const treasureSignGeo = bakeTreasureSignpostGeometry();

  // Group static foliage (occVoxelMat) & static metalwork/obelisks/pylons/signposts/portalBases (voxelMat) per zone -> 2 Meshes/zone total!
  const zoneOccBuckets: Array<Array<{ geo: BufferGeometry; x: number; y: number; z: number; ry: number; sc: number; tint?: number }>> =
    zoneVisualGroups.map(() => []);
  const zoneTrimBuckets: Array<Array<{ geo: BufferGeometry; x: number; y: number; z: number; ry: number; sc: number; tint?: number }>> =
    zoneVisualGroups.map(() => []);

  for (let i = 0; i < allCypress.length; i++) {
    const b = allCypress[i]!;
    zoneOccBuckets[nearestZoneIndex(b.x, b.z)]!.push({ geo: cypressGeo, x: b.x, y: 0, z: b.z, ry: b.ry, sc: b.sc });
  }
  for (let i = 0; i < allCrystals.length; i++) {
    const b = allCrystals[i]!;
    zoneOccBuckets[nearestZoneIndex(b.x, b.z)]!.push({ geo: crystalGeo, x: b.x, y: 0, z: b.z, ry: b.ry, sc: b.sc });
  }
  for (let i = 0; i < allLanterns.length; i++) {
    const l = allLanterns[i]!;
    zoneTrimBuckets[nearestZoneIndex(l.x, l.z)]!.push({ geo: lanternGeo, x: l.x, y: 0, z: l.z, ry: i * 0.78, sc: 1 });
  }
  for (let i = 0; i < portalObelisks.length; i++) {
    const ob = portalObelisks[i]!;
    zoneTrimBuckets[nearestZoneIndex(ob.x, ob.z)]!.push({ geo: obeliskGeo, x: ob.x, y: 0, z: ob.z, ry: ob.ry, sc: 1, tint: ob.c });
  }
  for (let i = 0; i < bridgePylons.length; i++) {
    const py = bridgePylons[i]!;
    zoneTrimBuckets[py.zoneIdx]!.push({ geo: pylonGeo, x: py.x, y: 0, z: py.z, ry: py.ry, sc: 1 });
  }
  for (let i = 0; i < routeSignposts.length; i++) {
    const rs = routeSignposts[i]!;
    zoneTrimBuckets[rs.zoneIdx]!.push({
      geo: rs.routeKind === 'weapon' ? weaponSignGeo : treasureSignGeo,
      x: rs.x,
      y: 0,
      z: rs.z,
      ry: rs.ry,
      sc: 1,
    });
  }
  for (let pi = 0; pi < portalEntries.length; pi++) {
    const entry = portalEntries[pi]!;
    const pt = entry.spec;
    zoneTrimBuckets[entry.zoneIdx]!.push({
      geo: portalBaseGeo,
      x: pt.x,
      y: -0.02,
      z: pt.z,
      ry: 0,
      sc: 1,
      tint: entry.kind === 'descent' ? 0xff7088 : 0xffffff,
    });
  }
  // Hide standalone portalBaseInst since all portal pedestals are now merged into their zone trim mesh (0 extra DC!)
  group.remove(portalBaseInst);

  // Per-zone static foliage/trim meshes (2D culled per island so triangles stay ~34k-44k << 65k AND DCs stay <= 45!)
  for (let zi = 0; zi < zoneVisualGroups.length; zi++) {
    const zInfo = map.zones[zi];
    if (zInfo?.isSideVault && zoneOccBuckets[zi]!.length > 0) {
      zoneTrimBuckets[zi]!.push(...zoneOccBuckets[zi]!);
      zoneOccBuckets[zi]!.length = 0;
    }
    const occMerged = bakeMergedVoxelPlacements(zoneOccBuckets[zi]!);
    if (occMerged) {
      const m = new Mesh(occMerged, occVoxelMat);
      m.receiveShadow = true;
      zoneVisualGroups[zi]!.grp.add(m);
      disposables.push(occMerged);
    }
    const trimMerged = bakeMergedVoxelPlacements(zoneTrimBuckets[zi]!);
    if (trimMerged) {
      const m = new Mesh(trimMerged, voxelMat);
      m.receiveShadow = true;
      zoneVisualGroups[zi]!.grp.add(m);
      disposables.push(trimMerged);
    }
  }
  cypressGeo.dispose();
  crystalGeo.dispose();
  lanternGeo.dispose();
  obeliskGeo.dispose();
  pylonGeo.dispose();
  weaponSignGeo.dispose();
  treasureSignGeo.dispose();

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
  group.add(lanternGlowInst);
  disposables.push(glowTex, lanternGlowGeo, lanternGlowMat, lanternGlowInst);

  const inViewXZ = (focusX: number, focusZ: number, x: number, z: number, padX = 0, padZ = 0): boolean =>
    Math.abs(x - focusX) <= 18.5 + padX && z >= focusZ - 22.5 - padZ && z <= focusZ + 12.5 + padZ;

  let lastWindowX = 1e9;
  let lastWindowZ = 1e9;
  const syncFocusWindow = (focusX: number, focusZ: number): void => {
    if (Math.abs(focusX - lastWindowX) < 2.2 && Math.abs(focusZ - lastWindowZ) < 2.2) return;
    lastWindowX = focusX;
    lastWindowZ = focusZ;

    for (let i = 0; i < zoneVisualGroups.length; i++) {
      const zg = zoneVisualGroups[i]!;
      const px = Math.max(10.5, zg.radius * 0.48);
      const pz = Math.max(11.0, zg.radius * 0.46);
      zg.grp.visible = inViewXZ(focusX, focusZ, zg.cx, zg.cz, px, pz);
    }
    for (let i = 0; i < bridgeVisualGroups.length; i++) {
      const bg = bridgeVisualGroups[i]!;
      if (!bg.isSideVault) {
        bg.grp.visible = inViewXZ(focusX, focusZ, bg.mx, bg.mz, 12, 11);
      }
    }

    let cCnt = 0;
    for (let i = 0; i < cliffBlocks.length; i++) {
      const b = cliffBlocks[i]!;
      if (!inViewXZ(focusX, focusZ, b.x, b.z, 5, 5)) continue;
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

    let lCnt = 0;
    for (let i = 0; i < allLanterns.length; i++) {
      const l = allLanterns[i]!;
      if (!inViewXZ(focusX, focusZ, l.x, l.z, 5, 5)) continue;
      dummy.position.set(l.x, 1.82, l.z);
      dummy.rotation.set(-0.68, 0, 0);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      lanternGlowInst.setMatrixAt(lCnt, dummy.matrix);
      lanternGlowInst.setColorAt(lCnt, tmpColor.setHex(l.color));
      lCnt++;
    }
    lanternGlowInst.count = lCnt;
    lanternGlowInst.visible = lCnt > 0;
    if (lCnt > 0) {
      lanternGlowInst.instanceMatrix.needsUpdate = true;
      if (lanternGlowInst.instanceColor) lanternGlowInst.instanceColor.needsUpdate = true;
    }

    if (fuseChannelInst) {
      let fCnt = 0;
      for (let i = 0; i < fuseSegments.length; i++) {
        const fs = fuseSegments[i]!;
        if (!inViewXZ(focusX, focusZ, fs.x, fs.z, 7, 7)) continue;
        dummy.position.set(fs.x, 0.01, fs.z);
        dummy.rotation.set(0, fs.ry, 0);
        dummy.scale.set(1.0, 1.0, fs.scZ);
        dummy.updateMatrix();
        fuseChannelInst.setMatrixAt(fCnt++, dummy.matrix);
      }
      fuseChannelInst.count = fCnt;
      fuseChannelInst.visible = fCnt > 0;
      if (fCnt > 0) fuseChannelInst.instanceMatrix.needsUpdate = true;
    }

    if (mirrorPanelInst) {
      let mCnt = 0;
      for (let i = 0; i < map.mirrorPanels.length; i++) {
        const mp = map.mirrorPanels[i]!;
        if (!inViewXZ(focusX, focusZ, mp.x, mp.z, 8, 8)) continue;
        dummy.position.set(mp.x, 0, mp.z);
        dummy.rotation.set(0, Math.atan2(mp.normalX, mp.normalZ), 0);
        dummy.scale.set(mp.halfWidth / 1.75, 1.0, 1.0);
        dummy.updateMatrix();
        mirrorPanelInst.setMatrixAt(mCnt++, dummy.matrix);
      }
      mirrorPanelInst.count = mCnt;
      mirrorPanelInst.visible = mCnt > 0;
      if (mCnt > 0) mirrorPanelInst.instanceMatrix.needsUpdate = true;
    }
  };
  syncFocusWindow(0, 0);

  return {
    group,
    update(
      time: number,
      unlockedStage: number,
      craters: readonly CraterMark[],
      liveMap: ArchipelagoMap,
      extractingStage: number,
      extractionProgress: number,
      focusX = 0,
      focusZ = 0,
      descentProgress = 0,
      glazePulses = [],
      windStates = [],
      extractingZoneId = -1,
    ) {
      syncFocusWindow(focusX, focusZ);
      timeUniform.value = time;
      const start = Math.max(0, craters.length - 8);
      for (let i = 0; i < 8; i++) {
        const cr = craters[start + i];
        if (cr) craterUniforms[i]!.set(cr.x, cr.z, cr.radius, cr.age);
        else craterUniforms[i]!.set(0, 0, 0, 0);
      }

      let sealedGateCount = 0;
      let barrierCount = 0;
      let guideCount = 0;
      for (let i = 0; i < bridgeBarriers.length; i++) {
        const bb = bridgeBarriers[i]!;
        const liveBridge = liveMap.bridges[bb.bridgeIndex];
        const bg = bridgeVisualGroups[bb.bridgeIndex];
        if (!liveBridge || !bg) continue;
        const fromZone = liveMap.zones[liveBridge.fromZoneId];
        const toZone = liveMap.zones[liveBridge.toZoneId];

        if (liveBridge.routeKind === 'side_vault') {
          const inWin = inViewXZ(focusX, focusZ, bg.mx, bg.mz, 12, 11);
          if (liveBridge.unlocked) {
            bg.grp.visible = inWin;
            bg.grp.position.y += (0 - bg.grp.position.y) * 0.16;
            if (Math.abs(bg.grp.position.y) < 0.01) bg.grp.position.y = 0;
            if (inWin) {
              dummy.position.set(bb.mx, bg.grp.position.y + 0.022, bb.mz);
              dummy.rotation.set(0, -bb.angle, 0);
              dummy.scale.set(bb.len * 0.86, 1, 1);
              dummy.updateMatrix();
              bridgeGuideInst.setMatrixAt(guideCount, dummy.matrix);
              bridgeGuideInst.setColorAt(guideCount, tmpColor.setHex(bb.guideColorHex));
              guideCount++;
            }
          } else {
            bg.grp.position.y = -6.2;
            bg.grp.visible = false;
          }
          continue;
        }

        const isOpen = (liveBridge.unlocked || unlockedStage >= liveBridge.toStage) && !liveBridge.sealedByChoice;
        const showBarrier =
          !isOpen &&
          !liveBridge.sealedByChoice &&
          Boolean(fromZone?.activated) &&
          inViewXZ(focusX, focusZ, bb.gateX, bb.gateZ, 9, 9);
        if (showBarrier) {
          dummy.position.set(bb.gateX, 1.16, bb.gateZ);
          dummy.rotation.set(0, -bb.angle + Math.PI * 0.5, 0);
          dummy.scale.set(bb.halfWidth * 2.02, 1, 1);
          dummy.updateMatrix();
          bridgeBarrierInst.setMatrixAt(barrierCount++, dummy.matrix);
        }

        if (isOpen && !toZone?.activated && inViewXZ(focusX, focusZ, bb.mx, bb.mz, 12, 11)) {
          dummy.position.set(bb.mx, 0.022, bb.mz);
          dummy.rotation.set(0, -bb.angle, 0);
          dummy.scale.set(bb.len * 0.86, 1, 1);
          dummy.updateMatrix();
          bridgeGuideInst.setMatrixAt(guideCount, dummy.matrix);
          bridgeGuideInst.setColorAt(guideCount, tmpColor.setHex(bb.guideColorHex));
          guideCount++;
        }

        if (
          liveBridge.sealedByChoice &&
          Boolean(fromZone?.activated) &&
          inViewXZ(focusX, focusZ, liveBridge.gateX, liveBridge.gateZ, 9, 9)
        ) {
          dummy.position.set(liveBridge.gateX, 0, liveBridge.gateZ);
          dummy.rotation.set(0, -liveBridge.gateAngle + Math.PI * 0.5, 0);
          dummy.scale.set(liveBridge.halfWidth / 2.95, 1.0, 1.0);
          dummy.updateMatrix();
          sealedGateInst.setMatrixAt(sealedGateCount, dummy.matrix);
          sealedGateInst.setColorAt(sealedGateCount, tmpColor.setHex(0xffffff));
          sealedGateCount++;
        }
      }
      bridgeBarrierInst.count = barrierCount;
      bridgeBarrierInst.visible = barrierCount > 0;
      if (barrierCount > 0) bridgeBarrierInst.instanceMatrix.needsUpdate = true;

      bridgeGuideInst.count = guideCount;
      bridgeGuideInst.visible = guideCount > 0;
      if (guideCount > 0) {
        bridgeGuideInst.instanceMatrix.needsUpdate = true;
        if (bridgeGuideInst.instanceColor) bridgeGuideInst.instanceColor.needsUpdate = true;
      }

      sealedGateInst.count = sealedGateCount;
      sealedGateInst.visible = sealedGateCount > 0;
      if (sealedGateCount > 0) {
        sealedGateInst.instanceMatrix.needsUpdate = true;
        if (sealedGateInst.instanceColor) sealedGateInst.instanceColor.needsUpdate = true;
      }

      let pRingCount = 0;
      let pBeamCount = 0;
      for (let i = 0; i < portalVisuals.length; i++) {
        const pv = portalVisuals[i]!;
        const zone = liveMap.zones[pv.zoneIdx];
        const isDescent = pv.kind === 'descent';
        const spec = isDescent ? zone?.descentPortal : zone?.portal;
        const active = Boolean(spec?.active && spec?.enabled);
        if (!active || !inViewXZ(focusX, focusZ, pv.x, pv.z, 10, 10)) continue;

        const matchExtract =
          extractingZoneId >= 0
            ? pv.zoneIdx === extractingZoneId
            : extractingStage === pv.stageIndex;
        const prog = isDescent ? descentProgress : matchExtract ? extractionProgress : 0;
        const channeling = active && prog > 0.01;
        const ringHex = isDescent
          ? channeling
            ? 0xff9b38
            : 0xff3b6b
          : channeling
            ? 0xffe066
            : pv.stageIndex === 4
              ? 0x42ffc0
              : 0x3df5b0;

        dummy.position.set(pv.x, 0.13, pv.z);
        dummy.rotation.set(0, time * (channeling ? 4.0 : 1.6), 0);
        dummy.scale.setScalar(2.02);
        dummy.updateMatrix();
        portalRingInst.setMatrixAt(pRingCount, dummy.matrix);
        portalRingInst.setColorAt(pRingCount, tmpColor.setHex(ringHex));
        pRingCount++;

        dummy.position.set(pv.x, 0.11, pv.z);
        dummy.rotation.set(0, -time * 2.2, 0);
        dummy.scale.setScalar(1.38);
        dummy.updateMatrix();
        portalRingInst.setMatrixAt(pRingCount, dummy.matrix);
        portalRingInst.setColorAt(pRingCount, tmpColor.setHex(isDescent ? 0xff4d6d : 0x2ceaa3));
        pRingCount++;

        if (channeling) {
          const progScale = 0.55 + prog * 1.45;
          dummy.position.set(pv.x, 0.15, pv.z);
          dummy.rotation.set(0, time * 5.2, 0);
          dummy.scale.setScalar(progScale);
          dummy.updateMatrix();
          portalRingInst.setMatrixAt(pRingCount, dummy.matrix);
          portalRingInst.setColorAt(pRingCount, tmpColor.setHex(isDescent ? 0xff8c38 : 0xffe066));
          pRingCount++;
        }

        const sc = channeling ? 1.0 + prog * 0.26 : 1.0;
        dummy.position.set(pv.x, 4.15, pv.z);
        dummy.rotation.set(0, time * (channeling ? 2.5 : 0.9) * (isDescent ? -1 : 1), 0);
        dummy.scale.set(sc, 1, sc);
        dummy.updateMatrix();
        portalBeamInst.setMatrixAt(pBeamCount, dummy.matrix);
        portalBeamInst.setColorAt(
          pBeamCount,
          tmpColor.setHex(
            isDescent ? (channeling ? 0xff9436 : 0xff3b6b) : channeling ? 0xffe066 : 0x3df5b0,
          ),
        );
        pBeamCount++;
      }
      portalRingInst.count = pRingCount;
      portalRingInst.visible = pRingCount > 0;
      if (pRingCount > 0) {
        portalRingInst.instanceMatrix.needsUpdate = true;
        if (portalRingInst.instanceColor) portalRingInst.instanceColor.needsUpdate = true;
      }
      portalBeamInst.count = pBeamCount;
      portalBeamInst.visible = pBeamCount > 0;
      if (pBeamCount > 0) {
        portalBeamInst.instanceMatrix.needsUpdate = true;
        if (portalBeamInst.instanceColor) portalBeamInst.instanceColor.needsUpdate = true;
      }

      // Ch 2: Animate live molten-glaze fuse pulses racing along channels!
      if (fusePulseInst) {
        const pCount = Math.min(16, glazePulses.length);
        fusePulseInst.count = pCount;
        fusePulseInst.visible = pCount > 0;
        for (let i = 0; i < pCount; i++) {
          const gp = glazePulses[i]!;
          const t = Math.max(0, Math.min(1, 1 - gp.timer / Math.max(0.01, gp.duration)));
          const px = gp.fromX + (gp.toX - gp.fromX) * t;
          const pz = gp.fromZ + (gp.toZ - gp.fromZ) * t;
          const pulseScale = 0.95 + Math.sin(time * 24 + i) * 0.22;
          dummy.position.set(px, 0.12, pz);
          dummy.rotation.set(0, Math.atan2(gp.toX - gp.fromX, gp.toZ - gp.fromZ), 0);
          dummy.scale.setScalar(pulseScale);
          dummy.updateMatrix();
          fusePulseInst.setMatrixAt(i, dummy.matrix);
        }
        if (pCount > 0) fusePulseInst.instanceMatrix.needsUpdate = true;
      }

      // Ch 3: Animate wind-lane directional chevrons (calm -> 1.4s warning -> 2.4s active gale)
      if (windChevronInst) {
        let wIdx = 0;
        for (let li = 0; li < windStates.length; li++) {
          const ws = windStates[li]!;
          const sp = ws.spec;
          if (!inViewXZ(focusX, focusZ, sp.cx, sp.cz, sp.halfLength + 6, 12)) continue;
          const ry = Math.atan2(sp.dirX, sp.dirZ);
          const perpX = -sp.dirZ;
          const perpZ = sp.dirX;
          const speed = ws.phase === 'active' ? 9.5 : ws.phase === 'warning' ? 5.2 : 1.1;
          const baseScale = ws.phase === 'active' ? 1.28 : ws.phase === 'warning' ? 1.06 : 0.62;
          const colHex =
            ws.phase === 'active'
              ? 0xb8fff5
              : ws.phase === 'warning'
                ? Math.sin(time * 18) > 0
                  ? 0xffd257
                  : 0x6bf7ff
                : 0x45a8a2;
          for (let c = 0; c < chevronsPerLane; c++) {
            const row = c < 3 ? -0.46 : 0.46;
            const colSlot = (c % 3) / 3;
            const travel = ((colSlot + time * (speed / Math.max(4, sp.halfLength * 2))) % 1) * 2 - 1;
            const wx = sp.cx + sp.dirX * (travel * (sp.halfLength - 1.2)) + perpX * (row * sp.halfWidth);
            const wz = sp.cz + sp.dirZ * (travel * (sp.halfLength - 1.2)) + perpZ * (row * sp.halfWidth);
            dummy.position.set(wx, 0.06, wz);
            dummy.rotation.set(0, ry, 0);
            dummy.scale.setScalar(baseScale);
            dummy.updateMatrix();
            windChevronInst.setMatrixAt(wIdx, dummy.matrix);
            windChevronInst.setColorAt(wIdx, tmpColor.setHex(colHex));
            wIdx++;
          }
        }
        windChevronInst.count = wIdx;
        windChevronInst.visible = wIdx > 0;
        if (wIdx > 0) {
          windChevronInst.instanceMatrix.needsUpdate = true;
          if (windChevronInst.instanceColor) windChevronInst.instanceColor.needsUpdate = true;
        }
      }

      // Ch 5: Sync Celestial Balance Counterweight Plates (physical depression + golden charge glow, 2D culled)
      if (balancePlateInst && liveMap.balancePlates.length > 0) {
        let bpCount = 0;
        for (let i = 0; i < liveMap.balancePlates.length; i++) {
          const bp = liveMap.balancePlates[i]!;
          if (!inViewXZ(focusX, focusZ, bp.x, bp.z, 10, 10)) continue;
          const depressY = -0.095 * bp.charge;
          dummy.position.set(bp.x, depressY, bp.z);
          dummy.rotation.set(0, bp.charge * 0.25, 0);
          dummy.scale.setScalar((bp.radius / 2.45) * (1 + bp.charge * 0.04));
          dummy.updateMatrix();
          balancePlateInst.setMatrixAt(bpCount, dummy.matrix);
          const hex =
            bp.cooldown > 0
              ? 0x76829e
              : bp.charge > 0.15
                ? Math.sin(time * 16) > 0
                  ? 0xfff099
                  : 0xffae42
                : 0xffffff;
          balancePlateInst.setColorAt(bpCount, tmpColor.setHex(hex));
          bpCount++;
        }
        balancePlateInst.count = bpCount;
        balancePlateInst.visible = bpCount > 0;
        if (bpCount > 0) {
          balancePlateInst.instanceMatrix.needsUpdate = true;
          if (balancePlateInst.instanceColor) balancePlateInst.instanceColor.needsUpdate = true;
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

function getThemePalette(
  theme: IslandTheme,
  chapter: ChapterId = 1,
): {
  stoneA: number;
  stoneB: number;
  metal: number;
  center: number;
  rim: number;
  moss: number;
} {
  if (chapter === 2) {
    // Ch 2: 熔釉双炉 — Dark Obsidian-Basalt Glaze Slabs & Molten Gold-Lava Seams
    return theme === 'boss_sanctum'
      ? { stoneA: 0x453238, stoneB: 0x2c1e24, metal: 0xff9a38, center: 0x211318, rim: 0x7a4232, moss: 0xc94e22 }
      : { stoneA: 0x5c4648, stoneB: 0x3f2e32, metal: 0xf5842e, center: 0x2d1d22, rim: 0x8c523a, moss: 0xb84820 };
  }
  if (chapter === 3) {
    // Ch 3: 裂风星环 — Wind-Eroded Celestial White-Jade & Celadon Marble
    return theme === 'boss_sanctum'
      ? { stoneA: 0xc8e2df, stoneB: 0x98bebe, metal: 0x4df5dc, center: 0x355c66, rim: 0x9ec8c8, moss: 0x2ab8a8 }
      : { stoneA: 0xdeeeeb, stoneB: 0xb4d2cf, metal: 0x42e8d4, center: 0x426b75, rim: 0xb8dad6, moss: 0x359e96 };
  }
  if (chapter === 4) {
    // Ch 4: 镜潮窑海 — Prism Violet-Silver Slate & Crystalline Mirror Quartz
    return theme === 'boss_sanctum'
      ? { stoneA: 0x78729e, stoneB: 0x524c78, metal: 0xd99eff, center: 0x2c2548, rim: 0x8e84b8, moss: 0x7856b8 }
      : { stoneA: 0xb4b6d8, stoneB: 0x8688b2, metal: 0xc88cff, center: 0x3e3b68, rim: 0x9ea0c8, moss: 0x6b58a8 };
  }
  if (chapter === 5) {
    // Ch 5: 天衡神枢 — Imperial Gilded Basalt & Sacred Celestial Gold
    return theme === 'boss_sanctum'
      ? { stoneA: 0x3f384a, stoneB: 0x282332, metal: 0xffcf4d, center: 0x1c1726, rim: 0x9c7834, moss: 0x9c3b2e }
      : { stoneA: 0x544b5e, stoneB: 0x383142, metal: 0xf5be42, center: 0x251f30, rim: 0xab8438, moss: 0x8a5e28 };
  }
  // Ch 1: 赤铜前哨 — Warm Sunset Copper Sandstone & Verdigris Jade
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

function bakeGlazeChannelSegmentGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(6, 2, 10);
  // Dark obsidian curb rails + glowing molten magma-glaze groove
  b.box(0, 0, 0, 1, 1, 9, 0x261c24);
  b.box(4, 0, 0, 5, 1, 9, 0x261c24);
  b.box(1, 0, 0, 4, 0, 9, 0xff7b26, 0.92);
  b.box(2, 0, 1, 3, 1, 8, 0xffd257, 1.0);
  return b.bake(0.115);
}

function bakeGlazePulseOrbGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(8, 6, 8);
  b.ellipsoid(3.5, 2.5, 3.5, 3.2, 2.0, 3.4, 0xff6b1a, 0.95);
  b.ellipsoid(3.5, 3.2, 3.5, 2.0, 1.4, 2.2, 0xfff08a, 1.0);
  return b.bake(0.13);
}

function bakeWindChevronGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 2, 12);
  // Crisp V-shaped directional wind-vane arrow pointing toward +Z
  for (let i = 0; i < 6; i++) {
    b.box(5 - i, 0, 8 - i, 6 - i, 1, 10 - i, 0x6bf7e8, 0.92);
    b.box(5 + i, 0, 8 - i, 6 + i, 1, 10 - i, 0x6bf7e8, 0.92);
  }
  b.box(5, 0, 9, 6, 1, 11, 0xe8fffb, 1.0);
  return b.bake(0.12);
}

function bakeMirrorPanelGeometry(): BufferGeometry {
  // Spans ~3.5m along X (28 * 0.125), ~2.25m tall (18 * 0.125), ~0.75m deep along Z (6 * 0.125)
  const b = new VoxelGridBuilder(28, 18, 6);
  // Heavy stepped star-slate plinth
  b.box(0, 0, 0, 27, 2, 5, 0x252844);
  b.box(1, 3, 1, 26, 4, 4, 0x3b3f68);
  // Ornate violet-gold side pillars & top prism arch
  b.box(1, 4, 1, 3, 16, 4, 0xc996ff, 0.35);
  b.box(24, 4, 1, 26, 16, 4, 0xc996ff, 0.35);
  b.box(1, 15, 1, 26, 16, 4, 0xe6b85c, 0.3);
  b.box(11, 16, 1, 16, 17, 4, 0x9ef7ff, 0.9);
  // High-gloss crystalline reflective mirror core (+Z and -Z faces)
  b.box(4, 4, 2, 23, 14, 3, 0x8ae8ff, 0.88);
  for (let d = 0; d < 9; d++) {
    b.box(6 + d, 5 + d, 1, 8 + d, 6 + d, 4, 0xf2fbff, 1.0);
  }
  return b.bake(0.125);
}

function bakeBalancePlateGeometry(): BufferGeometry {
  // ~4.9m diameter octagonal counterweight anvil pad (22 * 0.225)
  const b = new VoxelGridBuilder(22, 3, 22);
  b.cylinderY(10.5, 10.5, 10.2, 0, 0, 0x242034);
  b.cylinderY(10.5, 10.5, 9.4, 1, 1, 0xd99b38);
  b.cylinderY(10.5, 10.5, 7.8, 1, 1, 0x332c48);
  b.cylinderY(10.5, 10.5, 5.2, 1, 2, 0xf5c857, 0.65);
  b.cylinderY(10.5, 10.5, 2.8, 2, 2, 0xfff0a6, 0.95);
  // Cross scale-beam inlays
  b.box(10, 2, 2, 11, 2, 19, 0xffd866, 0.8);
  b.box(2, 2, 10, 19, 2, 11, 0xffd866, 0.8);
  return b.bake(0.225);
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

/** Left Armory Route Signpost: Bronze Sword-and-Cannon Totem with Cyan-Steel Star Crest */
function bakeWeaponSignpostGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 24, 10);
  // Heavy slate-bronze base
  b.box(2, 0, 2, 9, 2, 7, 0x242e44);
  b.box(3, 3, 3, 8, 5, 6, 0xa86b2c);
  // Central forged-bronze standard post + crossguard
  b.box(5, 6, 4, 6, 13, 5, 0xd98f38);
  b.box(1, 12, 3, 10, 13, 6, 0xe8ab48);
  // Crossed Gun Barrel & Glowing Cyan-Steel Broadsword Blade!
  b.box(1, 14, 4, 10, 15, 5, 0x3b4966);
  b.box(9, 14, 4, 11, 16, 5, 0xf5c676);
  b.box(4, 14, 4, 7, 21, 5, 0x52f2e8, 0.88);
  b.box(5, 21, 4, 6, 23, 5, 0xd8fffc, 1.0);
  return b.bake(0.12);
}

/** Right Treasure Route Signpost: Gilded Imperial Amphora Column with Radiant Amber Relic Gem */
function bakeTreasureSignpostGeometry(): BufferGeometry {
  const b = new VoxelGridBuilder(12, 24, 12);
  // Stepped obsidian-gold plinth
  b.box(2, 0, 2, 9, 2, 9, 0x282136);
  b.box(3, 3, 3, 8, 7, 8, 0xc98232);
  // Sculpted Gilded Treasure Amphora Urn + Twin Handles
  b.ellipsoid(5.5, 12.5, 5.5, 4.2, 4.4, 4.2, 0xf5b942, 0.25);
  b.cylinderY(5.5, 5.5, 4.4, 12, 13, 0xffe484, 0.55);
  b.box(1, 11, 5, 2, 15, 6, 0xe09b38);
  b.box(9, 11, 5, 10, 15, 6, 0xe09b38);
  b.cylinderY(5.5, 5.5, 2.6, 17, 18, 0xd98f38);
  // Crowned Radiant Gold-Amber Relic Gem
  b.box(4, 19, 4, 7, 22, 7, 0xffd866, 0.96);
  b.box(5, 22, 5, 6, 23, 6, 0xfff8c8, 1.0);
  return b.bake(0.12);
}

/** Physical Bronze Rune Seal Portcullis Gate blocking unchosen sibling bridges after route commitment */
function bakeBronzeSealPortcullisGeometry(): BufferGeometry {
  // ~5.9m wide (36 * 0.164), ~2.95m tall (18 * 0.164), ~0.82m deep (5 * 0.164)
  const b = new VoxelGridBuilder(36, 18, 5);
  // Threshold sill & heavy bronze header lintel
  b.box(0, 0, 1, 35, 1, 3, 0x24283b);
  b.box(0, 15, 0, 35, 17, 4, 0xa86428);
  b.box(1, 9, 1, 34, 10, 3, 0xc97b30);
  // Forged vertical bronze portcullis bars
  for (let x = 2; x <= 33; x += 5) {
    b.box(x, 1, 1, x + 1, 15, 3, 0x8f5324);
    b.box(x, 16, 1, x + 1, 17, 3, 0xf5b952);
  }
  // Central Glowing Crimson-Gold Lock Sigil Emblem
  b.box(14, 6, 0, 21, 13, 4, 0x3b1f2b);
  b.box(15, 7, 0, 20, 12, 4, 0xff4769, 0.92);
  b.box(17, 8, 0, 18, 11, 4, 0xffd866, 1.0);
  return b.bake(0.164);
}
