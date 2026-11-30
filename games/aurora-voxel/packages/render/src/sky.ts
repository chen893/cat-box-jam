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
  PlaneGeometry,
  Points,
  PointsMaterial,
  RGBAFormat,
  ShaderMaterial,
  SphereGeometry,
  UnsignedByteType,
} from 'three';
import type { IslandTheme } from '@aurora-voxel/core';

export interface SkyBackdrop {
  group: Group;
  update(time: number, focusX: number, focusZ: number): void;
  setTheme(theme: IslandTheme): void;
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
      const core = Math.pow(Math.max(0, 1 - d * 2.1), 2.0);
      const cross =
        Math.max(0, 1 - Math.min(dx, dy) * 14) * Math.max(0, 1 - Math.max(dx, dy) * 1.15) * 0.65;
      const a = Math.min(1, core + cross);
      const idx = (y * size + x) * 4;
      data[idx] = 240;
      data[idx + 1] = 250;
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
      const a = Math.pow(Math.max(0, 1 - d), 1.7) * 0.52;
      const idx = (y * size + x) * 4;
      data[idx] = 18;
      data[idx + 1] = 22;
      data[idx + 2] = 42;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function getAuroraColors(theme: IslandTheme): { primary: number; secondary: number; mist: number } {
  if (theme === 'kiln_bombs') {
    return { primary: 0xff8c42, secondary: 0xd93b6a, mist: 0x4a2420 };
  }
  if (theme === 'cliff_gauntlet') {
    return { primary: 0x4df0e6, secondary: 0x3b7bff, mist: 0x16345c };
  }
  if (theme === 'boss_sanctum') {
    return { primary: 0xff3e6c, secondary: 0xf5b952, mist: 0x4a162c };
  }
  return { primary: 0x2beaa3, secondary: 0x7a61fa, mist: 0x1a3b5c };
}

/**
 * Pure Cosmic Aurora Sky Dome + Starfield + 3D Curtains + Circling Star-Birds.
 * Follows the player smoothly across the 130m seamless archipelago (NO fake background bridges or fake sister islands!).
 */
export function createSkyBackdrop(initialTheme: IslandTheme = 'outpost'): SkyBackdrop {
  const group = new Group();
  group.name = 'celestial-kiln-sky';

  const initCols = getAuroraColors(initialTheme);
  const uAuroraA = { value: new Color(initCols.primary) };
  const uAuroraB = { value: new Color(initCols.secondary) };
  const targetA = new Color(initCols.primary);
  const targetB = new Color(initCols.secondary);
  const targetMist = new Color(initCols.mist);

  // 1. Deep Obsidian-Indigo Dome
  const skyGeo = new SphereGeometry(220, 28, 18);
  const skyMat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uAuroraA, uAuroraB },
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
      uniform vec3 uAuroraA;
      uniform vec3 uAuroraB;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 abyss = vec3(0.032, 0.05, 0.115);
        vec3 mid = vec3(0.072, 0.105, 0.215);
        vec3 zenith = vec3(0.048, 0.075, 0.165);
        vec3 col = mix(abyss, mid, smoothstep(0.18, 0.52, h));
        col = mix(col, zenith, smoothstep(0.55, 0.92, h));
        float band = sin(vDir.x * 4.5 + uTime * 0.14) * cos(vDir.z * 3.8 - uTime * 0.11);
        float glow = smoothstep(0.32, 0.56, h) * smoothstep(0.84, 0.50, h);
        col += mix(uAuroraA, uAuroraB, band * 0.5 + 0.5) * glow * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Crisp Pinpoint Starfield
  const starCount = 520;
  const starPos = new Float32Array(starCount * 3);
  const starCol = new Float32Array(starCount * 3);
  let s = 918273;
  const nextRand = (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < starCount; i++) {
    const theta = nextRand() * Math.PI * 2;
    const phi = Math.acos(nextRand() * 1.82 - 0.91);
    const r = 135 + nextRand() * 52;
    starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPos[i * 3 + 1] = Math.cos(phi) * r;
    starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    const tint = nextRand();
    starCol[i * 3] = tint > 0.72 ? 1.0 : tint > 0.35 ? 0.84 : 0.72;
    starCol[i * 3 + 1] = tint > 0.72 ? 0.92 : 0.95;
    starCol[i * 3 + 2] = tint > 0.72 ? 0.75 : 1.0;
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new BufferAttribute(starPos, 3));
  starGeo.setAttribute('color', new BufferAttribute(starCol, 3));
  const starTex = createCrispStarTexture();
  const starMat = new PointsMaterial({
    size: 2.0,
    map: starTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    blending: AdditiveBlending,
    sizeAttenuation: true,
  });
  const starPoints = new Points(starGeo, starMat);
  group.add(starPoints);

  // 3. 3D Curved Aurora Curtains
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
        pos.x += sin(uv.x * 11.0 + uTime * 0.55) * 2.2;
        pos.z += cos(uv.x * 9.0 - uTime * 0.45) * 2.0;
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
        float horiz = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
        float botEdge = smoothstep(0.0, 0.16, vUv.y);
        float topFade = pow(1.0 - smoothstep(0.18, 1.0, vUv.y), 1.6);
        float streaks = 0.55 + 0.45 * sin(vUv.x * 46.0 + uTime * 0.8 + sin(vUv.x * 14.0 - uTime * 0.4) * 2.0);
        vec3 col = mix(uAuroraA, uAuroraB, smoothstep(0.12, 0.78, vUv.y));
        float alpha = horiz * botEdge * topFade * streaks * 0.4;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const curtainGeo1 = new CylinderGeometry(46, 46, 28, 44, 4, true, -2.55, 2.45);
  const curtain1 = new Mesh(curtainGeo1, curtainMat);
  curtain1.position.set(0, -1.5, -8);
  const curtainGeo2 = new CylinderGeometry(58, 58, 32, 44, 4, true, 1.15, 2.2);
  const curtain2 = new Mesh(curtainGeo2, curtainMat);
  curtain2.position.set(0, -3.5, 6);
  group.add(curtain1, curtain2);

  // 4. Cosmic abyssal mist beneath current island
  const glowTex = createSoftGlowTexture();
  const mistGeo = new PlaneGeometry(66, 66);
  mistGeo.rotateX(-Math.PI / 2);
  const mistMat = new MeshBasicMaterial({
    map: glowTex,
    color: initCols.mist,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
    blending: AdditiveBlending,
  });
  const mistPlane = new Mesh(mistGeo, mistMat);
  mistPlane.position.y = -5.5;
  group.add(mistPlane);

  // 5. Flock of origami star-birds circling smoothly
  const birdCount = 8;
  const birdGeo = new BufferGeometry();
  birdGeo.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([
        0, 0, 0.3, -0.5, 0.12, -0.14, 0, 0, -0.22,
        0, 0, 0.3, 0, 0, -0.22, 0.5, 0.12, -0.14,
      ]),
      3,
    ),
  );
  birdGeo.computeVertexNormals();
  const birdMat = new MeshBasicMaterial({
    color: 0xd4fff8,
    side: DoubleSide,
    transparent: true,
    opacity: 0.85,
  });
  const birdInst = new InstancedMesh(birdGeo, birdMat, birdCount);
  birdInst.frustumCulled = false;
  birdInst.instanceMatrix.setUsage(DynamicDrawUsage);
  group.add(birdInst);
  const dummy = new Object3D();
  const birdM = new Matrix4();

  return {
    group,
    setTheme(theme: IslandTheme) {
      const c = getAuroraColors(theme);
      targetA.setHex(c.primary);
      targetB.setHex(c.secondary);
      targetMist.setHex(c.mist);
    },
    update(time: number, focusX: number, focusZ: number) {
      // Smoothly center the cosmic sky & aurora around the player as they traverse the 130m archipelago!
      group.position.set(focusX, 0, focusZ);
      uAuroraA.value.lerp(targetA, 0.04);
      uAuroraB.value.lerp(targetB, 0.04);
      mistMat.color.lerp(targetMist, 0.04);

      skyMat.uniforms.uTime!.value = time;
      curtainMat.uniforms.uTime!.value = time;
      starPoints.rotation.y = time * 0.008;

      for (let i = 0; i < birdCount; i++) {
        const orbitR = 19.5 + (i % 3) * 3.5;
        const speed = 0.2 + (i % 4) * 0.035;
        const ang = time * speed + i * ((Math.PI * 2) / birdCount);
        dummy.position.set(
          Math.cos(ang) * orbitR,
          4.8 + Math.sin(time * 1.4 + i * 1.7) * 1.2 + (i % 3) * 0.6,
          Math.sin(ang) * orbitR,
        );
        dummy.rotation.set(0, -ang, Math.sin(time * 7.5 + i * 2.1) * 0.25);
        dummy.scale.set(0.8, 0.72 + 0.42 * Math.sin(time * 9.5 + i * 1.9), 0.8);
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
      curtainGeo1.dispose();
      curtainGeo2.dispose();
      curtainMat.dispose();
      mistGeo.dispose();
      mistMat.dispose();
      glowTex.dispose();
      birdGeo.dispose();
      birdMat.dispose();
      birdInst.dispose();
    },
  };
}
