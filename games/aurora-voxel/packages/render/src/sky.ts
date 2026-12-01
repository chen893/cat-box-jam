import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Points,
  PointsMaterial,
  RingGeometry,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  UnsignedByteType,
} from 'three';
import type { ChapterId, IslandTheme } from '@aurora-voxel/core';

export interface SkyBackdrop {
  group: Group;
  update(time: number, focusX: number, focusZ: number): void;
  setTheme(theme: IslandTheme, chapter?: ChapterId): void;
  getFogColor(): number;
  dispose(): void;
}

/** Zero-DOM procedural radial glow DataTexture */
export function createSoftGlowTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(Math.max(0, 1 - d), 2.2);
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Zero-DOM crisp 4-point pinpoint star DataTexture */
export function createCrispStarTexture(): DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x + 0.5 - half) / half;
      const dy = Math.abs(y + 0.5 - half) / half;
      const d = Math.hypot(dx, dy);
      const core = Math.pow(Math.max(0, 1 - d * 1.95), 1.85);
      const cross =
        Math.max(0, 1 - Math.min(dx, dy) * 12) * Math.max(0, 1 - Math.max(dx, dy) * 1.1) * 0.72;
      const a = Math.min(1, core + cross);
      const idx = (y * size + x) * 4;
      data[idx] = 246;
      data[idx + 1] = 252;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Zero-DOM soft dark-indigo grounding contact shadow DataTexture */
export function createContactShadowTexture(): DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - half) / half;
      const dy = (y + 0.5 - half) / half;
      const d = Math.min(1, Math.hypot(dx, dy));
      const a = Math.pow(Math.max(0, 1 - d), 1.75) * 0.56;
      const idx = (y * size + x) * 4;
      data[idx] = 16;
      data[idx + 1] = 20;
      data[idx + 2] = 40;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface SkyPalette {
  deep: number;
  mid: number;
  horizon: number;
  primary: number;
  secondary: number;
  mist: number;
  ring: number;
  fog: number;
}

function getChapterSkyPalette(theme: IslandTheme, chapter: ChapterId = 1): SkyPalette {
  let base: SkyPalette;
  if (chapter === 2) {
    // Ch 2: 熔釉双炉 — Molten Gold & Dark Volcanic Crimson Furnace Sea
    base = {
      deep: 0x16070d,
      mid: 0x2f1019,
      horizon: 0x5d2118,
      primary: 0xff842b,
      secondary: 0xffcf52,
      mist: 0x571a14,
      ring: 0xff9638,
      fog: 0x220c13,
    };
  } else if (chapter === 3) {
    // Ch 3: 裂风星环 — High-Altitude Emerald-Cyan Stratosphere & Wind Aurora
    base = {
      deep: 0x051828,
      mid: 0x0d314d,
      horizon: 0x185875,
      primary: 0x3ef7d8,
      secondary: 0x5cb8ff,
      mist: 0x144b61,
      ring: 0x5ef7e2,
      fog: 0x0b263c,
    };
  } else if (chapter === 4) {
    // Ch 4: 镜潮窑海 — Star-Vortex Violet-Silver Prism Dreamscape
    base = {
      deep: 0x0d0924,
      mid: 0x201547,
      horizon: 0x3d266e,
      primary: 0xc985ff,
      secondary: 0x7eeaff,
      mist: 0x311d59,
      ring: 0xdfb8ff,
      fog: 0x181036,
    };
  } else if (chapter === 5) {
    // Ch 5: 天衡神枢 — Gilded Deep-Space Imperial Obsidian-Gold Cosmos
    base = {
      deep: 0x090814,
      mid: 0x1e162b,
      horizon: 0x473219,
      primary: 0xffd257,
      secondary: 0xff6b4a,
      mist: 0x3f2a14,
      ring: 0xffe27a,
      fog: 0x16121f,
    };
  } else {
    // Ch 1: 赤铜前哨 — Warm Sunset Copper Dusk & Jade Kiln Fire
    base = {
      deep: 0x081024,
      mid: 0x152546,
      horizon: 0x38283e,
      primary: 0x2ceaa3,
      secondary: 0xff984f,
      mist: 0x2e2844,
      ring: 0xf5c676,
      fog: 0x0d1b3a,
    };
  }

  if (theme === 'boss_sanctum') {
    return {
      ...base,
      secondary: chapter === 3 ? 0xffbe55 : chapter === 4 ? 0xff6be8 : 0xff4668,
      ring: chapter === 5 ? 0xffe885 : 0xff8266,
    };
  }
  return base;
}

/**
 * Cosmic Star-Kiln Abyss Dome + Nebula Galaxy + Isometric-Framed Aurora Curtains + Sunken Astrolabe Rings + Star-Birds.
 * Supports 5 distinct Star-Realm Chapters (Ch 1..5) with smooth real-time theme transitions.
 */
export function createSkyBackdrop(
  initialTheme: IslandTheme = 'outpost',
  initialChapter: ChapterId = 1,
): SkyBackdrop {
  const group = new Group();
  group.name = 'celestial-kiln-sky';

  let currentChapter: ChapterId = initialChapter;
  const initCols = getChapterSkyPalette(initialTheme, initialChapter);
  let currentFogHex = initCols.fog;

  const uSkyDeep = { value: new Color(initCols.deep) };
  const uSkyMid = { value: new Color(initCols.mid) };
  const uSkyHorizon = { value: new Color(initCols.horizon) };
  const uAuroraA = { value: new Color(initCols.primary) };
  const uAuroraB = { value: new Color(initCols.secondary) };
  const uMist = { value: new Color(initCols.mist) };

  const targetDeep = new Color(initCols.deep);
  const targetMid = new Color(initCols.mid);
  const targetHorizon = new Color(initCols.horizon);
  const targetA = new Color(initCols.primary);
  const targetB = new Color(initCols.secondary);
  const targetMist = new Color(initCols.mist);
  const targetRing = new Color(initCols.ring);

  // 1. Deep Cosmic Nebula & Aurora Abyss Dome
  const skyGeo = new SphereGeometry(195, 28, 20);
  const skyMat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uSkyDeep,
      uSkyMid,
      uSkyHorizon,
      uAuroraA,
      uAuroraB,
      uMist,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uSkyDeep;
      uniform vec3 uSkyMid;
      uniform vec3 uSkyHorizon;
      uniform vec3 uAuroraA;
      uniform vec3 uAuroraB;
      uniform vec3 uMist;
      varying vec3 vDir;

      float shash(vec2 p) {
        p = fract(p * vec2(127.1, 311.7));
        p += dot(p, p + 34.23);
        return fract(p.x * p.y);
      }
      float snoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(shash(i), shash(i + vec2(1.0, 0.0)), f.x),
                   mix(shash(i + vec2(0.0, 1.0)), shash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uSkyDeep, uSkyMid, smoothstep(0.06, 0.34, h));
        col = mix(col, uSkyHorizon, smoothstep(0.32, 0.58, h) * smoothstep(0.92, 0.52, h));

        // Swirling Milky-Way Nebula Wisp across the abyssal void (visible at -38deg isometric pitch!)
        vec2 nebUv = vDir.xz / (abs(vDir.y) + 0.62);
        float n1 = snoise(nebUv * 2.4 + vec2(uTime * 0.022, -uTime * 0.018));
        float n2 = snoise(nebUv * 5.1 - vec2(uTime * 0.03, uTime * 0.02));
        float neb = smoothstep(0.36, 0.86, n1 * 0.65 + n2 * 0.35);
        float galaxyDiag = exp(-pow((vDir.x * 0.68 + vDir.y * 0.55 + vDir.z * 0.25 + 0.18) * 2.3, 2.0));
        vec3 nebCol = mix(uAuroraB, uAuroraA, smoothstep(0.25, 0.75, n2));
        col += nebCol * (neb * 0.12 + galaxyDiag * 0.11);

        // Vertical shimmering aurora borealis curtains framing the northern abyss horizon
        float az = atan(vDir.x, -vDir.z);
        float ribWave = sin(az * 7.0 + uTime * 0.35 + sin(az * 3.0 - uTime * 0.2) * 1.6) * 0.5 + 0.5;
        float fineFold = sin(az * 22.0 - uTime * 0.65) * 0.5 + 0.5;
        float vBand = smoothstep(0.14, 0.38, h) * smoothstep(0.72, 0.42, h);
        float northMask = smoothstep(-0.2, 0.65, -vDir.z);
        col += mix(uAuroraA, uAuroraB, fineFold * 0.45) * pow(ribWave, 1.6) * (0.65 + 0.35 * fineFold) * vBand * northMask * 0.25;
        // Subtle sunken abyssal astrolabe rings folded directly into sky shader (saves 1 Draw Call!)
        if (vDir.y < -0.05) {
          vec2 groundXZ = vDir.xz * (-28.0 / min(-0.08, vDir.y));
          float gr = length(groundXZ);
          float r1 = smoothstep(0.45, 0.08, abs(gr - 25.8));
          float r2 = smoothstep(0.40, 0.08, abs(gr - 34.2));
          col += uAuroraA * (r1 + r2 * 0.7) * 0.16 * smoothstep(-0.05, -0.25, vDir.y);
        }
        col += uMist * smoothstep(0.45, 0.05, h) * 0.36;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Crisp Multi-Depth Starfield & Drifting Kiln Stardust
  const starCount = 560;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let s = 918273;
  const nextRand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < starCount; i++) {
    const theta = nextRand() * Math.PI * 2;
    if (i < 96) {
      const r = 23 + nextRand() * 26;
      starPos[i * 3] = Math.cos(theta) * r;
      starPos[i * 3 + 1] = -14 + nextRand() * 17;
      starPos[i * 3 + 2] = Math.sin(theta) * r;
      const warm = i % 2 === 0;
      starCol[i * 3] = warm ? 1.0 : 0.45;
      starCol[i * 3 + 1] = warm ? 0.86 : 0.98;
      starCol[i * 3 + 2] = warm ? 0.48 : 0.92;
    } else {
      const u = nextRand() * 1.55 - 0.88;
      const clampedU = Math.max(-0.95, Math.min(0.95, u));
      const sinP = Math.sqrt(1 - clampedU * clampedU);
      const r = 95 + nextRand() * 55;
      starPos[i * 3] = sinP * Math.cos(theta) * r;
      starPos[i * 3 + 1] = clampedU * r;
      starPos[i * 3 + 2] = sinP * Math.sin(theta) * r;
      const tint = nextRand();
      starCol[i * 3] = tint > 0.72 ? 1.0 : tint > 0.36 ? 0.76 : 0.65;
      starCol[i * 3 + 1] = tint > 0.72 ? 0.88 : 0.96;
      starCol[i * 3 + 2] = tint > 0.72 ? 0.64 : 1.0;
    }
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new BufferAttribute(starCol, 3));
  const starTex = createCrispStarTexture();
  const starMat = new PointsMaterial({
    size: 2.85,
    map: starTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: AdditiveBlending,
    sizeAttenuation: true,
  });
  const starPoints = new Points(starGeo, starMat);
  group.add(starPoints);

  // 3. 3D Curved Aurora Silk Curtains positioned directly in the isometric cliff-edge backdrop!
  const curtainMat = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uAuroraA, uAuroraB },
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 pos = position;
        pos.x += sin(uv.x * 10.0 + uTime * 0.52) * 2.4;
        pos.z += cos(uv.x * 8.5 - uTime * 0.42) * 2.1;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform float uTime;
      uniform vec3 uAuroraA;
      uniform vec3 uAuroraB;
      varying vec2 vUv;
      void main() {
        float horiz = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float botEdge = smoothstep(0.0, 0.24, vUv.y);
        float topFade = pow(1.0 - smoothstep(0.22, 1.0, vUv.y), 1.55);
        float streaks = 0.48 + 0.52 * sin(vUv.x * 42.0 + uTime * 0.75 + sin(vUv.x * 13.0 - uTime * 0.35) * 2.2);
        vec3 col = mix(uAuroraA, uAuroraB, smoothstep(0.15, 0.82, vUv.y));
        float alpha = horiz * botEdge * topFade * streaks * 0.34;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const curtainGeo1 = new CylinderGeometry(38, 42, 34, 36, 1, true, -2.55, 2.35);
  curtainGeo1.translate(0, -14.5, -6);
  const curtainGeo2 = new CylinderGeometry(50, 54, 38, 36, 1, true, 1.18, 2.25);
  curtainGeo2.translate(0, -17.5, 4);
  const p1 = curtainGeo1.getAttribute('position') as BufferAttribute;
  const p2 = curtainGeo2.getAttribute('position') as BufferAttribute;
  const u1 = curtainGeo1.getAttribute('uv') as BufferAttribute;
  const u2 = curtainGeo2.getAttribute('uv') as BufferAttribute;
  const i1 = curtainGeo1.getIndex()!;
  const i2 = curtainGeo2.getIndex()!;
  const mergedPos = new Float32Array(p1.array.length + p2.array.length);
  mergedPos.set(p1.array as Float32Array, 0);
  mergedPos.set(p2.array as Float32Array, p1.array.length);
  const mergedUv = new Float32Array(u1.array.length + u2.array.length);
  mergedUv.set(u1.array as Float32Array, 0);
  mergedUv.set(u2.array as Float32Array, u1.array.length);
  const mergedIdx = new Uint16Array(i1.count + i2.count);
  mergedIdx.set(i1.array as Uint16Array, 0);
  const vOffset = p1.count;
  for (let k = 0; k < i2.count; k++) mergedIdx[i1.count + k] = (i2.array as Uint16Array)[k]! + vOffset;
  const curtainMergedGeo = new BufferGeometry();
  curtainMergedGeo.setAttribute('position', new BufferAttribute(mergedPos, 3));
  curtainMergedGeo.setAttribute('uv', new BufferAttribute(mergedUv, 2));
  curtainMergedGeo.setIndex(new BufferAttribute(mergedIdx, 1));
  curtainGeo1.dispose();
  curtainGeo2.dispose();
  const curtainsMesh = new Mesh(curtainMergedGeo, curtainMat);
  group.add(curtainsMesh);

  // 4. Sunken Ancient Celestial Astrolabe Rings beneath the Floating Islands!
  const astroRingMat = new MeshBasicMaterial({
    color: initCols.ring,
    transparent: true,
    opacity: 0.22,
    side: DoubleSide,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const astroRingGeo1 = new RingGeometry(25.5, 26.25, 44).rotateX(-Math.PI / 2);
  astroRingGeo1.translate(0, -11.5, 0);
  const astroRingGeo2 = new RingGeometry(34.0, 34.55, 6).rotateX(-Math.PI / 2);
  astroRingGeo2.translate(0, -16.5, 0);
  const arP1 = astroRingGeo1.getAttribute('position') as BufferAttribute;
  const arP2 = astroRingGeo2.getAttribute('position') as BufferAttribute;
  const arI1 = astroRingGeo1.getIndex()!;
  const arI2 = astroRingGeo2.getIndex()!;
  const arPos = new Float32Array(arP1.array.length + arP2.array.length);
  arPos.set(arP1.array as Float32Array, 0);
  arPos.set(arP2.array as Float32Array, arP1.array.length);
  const arIdx = new Uint16Array(arI1.count + arI2.count);
  arIdx.set(arI1.array as Uint16Array, 0);
  for (let k = 0; k < arI2.count; k++) arIdx[arI1.count + k] = (arI2.array as Uint16Array)[k]! + arP1.count;
  const astroRingsGeo = new BufferGeometry();
  astroRingsGeo.setAttribute('position', new BufferAttribute(arPos, 3));
  astroRingsGeo.setIndex(new BufferAttribute(arIdx, 1));
  astroRingGeo1.dispose();
  astroRingGeo2.dispose();
  const astroRings = new Mesh(astroRingsGeo, astroRingMat);
  astroRings.visible = false;
  group.add(astroRings);

  // 5. Flock of origami star-birds circling smoothly
  const birdCount = 8;
  const birdGeo = new BufferGeometry();
  birdGeo.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        0, 0, 0.32, -0.52, 0.14, -0.15, 0, 0, -0.22,
        0, 0, 0.32, 0, 0, -0.22, 0.52, 0.14, -0.15,
      ]),
      3,
    ),
  );
  birdGeo.computeVertexNormals();
  const birdMat = new MeshBasicMaterial({
    color: 0xd8fff9,
    side: DoubleSide,
    transparent: true,
    opacity: 0.86,
  });
  const birdInst = new InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;
  birdInst.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(birdInst);
  const dummy = new Object3D();
  const birdM = new Matrix4();

  return {
    group,
    getFogColor() {
      return currentFogHex;
    },
    setTheme(theme: IslandTheme, chapter?: ChapterId) {
      if (chapter !== undefined) {
        currentChapter = chapter;
      }
      const c = getChapterSkyPalette(theme, currentChapter);
      currentFogHex = c.fog;
      targetDeep.setHex(c.deep);
      targetMid.setHex(c.mid);
      targetHorizon.setHex(c.horizon);
      targetA.setHex(c.primary);
      targetB.setHex(c.secondary);
      targetMist.setHex(c.mist);
      targetRing.setHex(c.ring);
    },
    update(time: number, focusX: number, focusZ: number) {
      group.position.set(focusX, 0, focusZ);
      uSkyDeep.value.lerp(targetDeep, 0.05);
      uSkyMid.value.lerp(targetMid, 0.05);
      uSkyHorizon.value.lerp(targetHorizon, 0.05);
      uAuroraA.value.lerp(targetA, 0.05);
      uAuroraB.value.lerp(targetB, 0.05);
      uMist.value.lerp(targetMist, 0.05);
      astroRingMat.color.lerp(targetRing, 0.05);

      skyMat.uniforms.uTime!.value = time;
      curtainMat.uniforms.uTime!.value = time;
      starPoints.rotation.y = time * 0.012;
      astroRings.rotation.y = time * 0.038;

      for (let i = 0; i < birdCount; i++) {
        const orbitR = 20.5 + (i % 3) * 3.4;
        const speed = 0.2 + (i % 4) * 0.035;
        const ang = time * speed + i * ((Math.PI * 2) / birdCount);
        dummy.position.set(
          Math.cos(ang) * orbitR,
          3.4 + Math.sin(time * 1.4 + i * 1.7) * 1.2 + (i % 3) * 0.6,
          Math.sin(ang) * orbitR,
        );
        dummy.rotation.set(0, -ang, Math.sin(time * 7.5 + i * 2.1) * 0.25);
        dummy.scale.set(0.85, 0.72 + 0.42 * Math.sin(time * 9.5 + i * 1.9), 0.85);
        dummy.updateMatrix();
        birdM.copy(dummy.matrix);
        birdInst.setMatrixAt(i, birdM);
      }
      birdInst.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      starTex.dispose();
      curtainMergedGeo.dispose();
      curtainMat.dispose();
      astroRingsGeo.dispose();
      astroRingMat.dispose();
      birdGeo.dispose();
      birdMat.dispose();
      birdInst.dispose();
    },
  };
}
