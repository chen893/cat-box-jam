import {
  BufferAttribute,
  BufferGeometry,
  Color,
  MeshLambertMaterial,
  type Vector3,
} from 'three';

/**
 * Lightweight true-voxel geometry baker with hidden-face culling,
 * 4-neighbor per-vertex AO (with quad diagonal flip to remove interpolation artifacts),
 * per-voxel selective self-illumination (`aEmissive`), and unit-face UVs for micro-bevels.
 */
export class VoxelGridBuilder {
  readonly sx: number;
  readonly sy: number;
  readonly sz: number;
  private readonly data: Int32Array; // -1 = empty, >=0 = 0xRRGGBB hex color
  private readonly emissiveData: Uint8Array; // 0..255 -> 0.0..1.0 selective emissive

  constructor(sx: number, sy: number, sz: number) {
    this.sx = sx;
    this.sy = sy;
    this.sz = sz;
    this.data = new Int32Array(sx * sy * sz).fill(-1);
    this.emissiveData = new Uint8Array(sx * sy * sz);
  }

  private idx(x: number, y: number, z: number): number {
    return x + this.sx * (z + this.sz * y);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && x < this.sx && y >= 0 && y < this.sy && z >= 0 && z < this.sz;
  }

  set(x: number, y: number, z: number, hex: number, emissive = 0): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (this.inBounds(ix, iy, iz)) {
      const i = this.idx(ix, iy, iz);
      this.data[i] = hex;
      this.emissiveData[i] = Math.round(Math.max(0, Math.min(1, emissive)) * 255);
    }
  }

  clear(x: number, y: number, z: number): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (this.inBounds(ix, iy, iz)) {
      const i = this.idx(ix, iy, iz);
      this.data[i] = -1;
      this.emissiveData[i] = 0;
    }
  }

  isSolid(x: number, y: number, z: number): number {
    if (!this.inBounds(x, y, z)) return 0;
    return this.data[this.idx(x, y, z)]! >= 0 ? 1 : 0;
  }

  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    hex: number,
    emissive = 0,
  ): void {
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
      for (let z = Math.floor(z0); z <= Math.floor(z1); z++) {
        for (let x = Math.floor(x0); x <= Math.floor(x1); x++) {
          this.set(x, y, z, hex, emissive);
        }
      }
    }
  }

  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    hex: number,
    emissive = 0,
  ): void {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++) {
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const dx = (x - cx) / rx;
          const dy = (y - cy) / ry;
          const dz = (z - cz) / rz;
          if (dx * dx + dy * dy + dz * dz <= 1.0) {
            this.set(x, y, z, hex, emissive);
          }
        }
      }
    }
  }

  cylinderY(
    cx: number,
    cz: number,
    r: number,
    y0: number,
    y1: number,
    hex: number,
    emissive = 0,
  ): void {
    const rSq = r * r;
    for (let y = Math.floor(y0); y <= Math.floor(y1); y++) {
      for (let z = Math.floor(cz - r); z <= Math.ceil(cz + r); z++) {
        for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
          const dx = x - cx;
          const dz = z - cz;
          if (dx * dx + dz * dz <= rSq) {
            this.set(x, y, z, hex, emissive);
          }
        }
      }
    }
  }

  bake(voxelSize: number, centerX = true, centerZ = true, offsetY = 0): BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const uvs: number[] = [];
    const aos: number[] = [];
    const emissives: number[] = [];
    const indices: number[] = [];

    const ox = centerX ? -this.sx * 0.5 : 0;
    const oz = centerZ ? -this.sz * 0.5 : 0;
    const tmpCol = new Color();

    // 6 cardinal faces with CCW corner offsets and tangent axes (axisA = u, axisB = v) for AO & greedy 2D quad merging
    const faces: Array<{
      n: [number, number, number];
      u: [number, number, number];
      v: [number, number, number];
      normAxis: 0 | 1 | 2;
      axisA: 0 | 1 | 2;
      axisB: 0 | 1 | 2;
      swapUvSpan: boolean;
      corners: Array<[number, number, number, number, number]>; // [dx, dy, dz, su, sv]
    }> = [
      {
        n: [0, 1, 0],
        u: [1, 0, 0],
        v: [0, 0, 1],
        normAxis: 1,
        axisA: 0,
        axisB: 2,
        swapUvSpan: false,
        corners: [
          [0, 1, 1, -1, 1],
          [1, 1, 1, 1, 1],
          [1, 1, 0, 1, -1],
          [0, 1, 0, -1, -1],
        ],
      },
      {
        n: [0, -1, 0],
        u: [1, 0, 0],
        v: [0, 0, 1],
        normAxis: 1,
        axisA: 0,
        axisB: 2,
        swapUvSpan: false,
        corners: [
          [0, 0, 0, -1, -1],
          [1, 0, 0, 1, -1],
          [1, 0, 1, 1, 1],
          [0, 0, 1, -1, 1],
        ],
      },
      {
        n: [1, 0, 0],
        u: [0, 1, 0],
        v: [0, 0, 1],
        normAxis: 0,
        axisA: 1,
        axisB: 2,
        swapUvSpan: true,
        corners: [
          [1, 0, 1, -1, 1],
          [1, 0, 0, -1, -1],
          [1, 1, 0, 1, -1],
          [1, 1, 1, 1, 1],
        ],
      },
      {
        n: [-1, 0, 0],
        u: [0, 1, 0],
        v: [0, 0, 1],
        normAxis: 0,
        axisA: 1,
        axisB: 2,
        swapUvSpan: true,
        corners: [
          [0, 0, 0, -1, -1],
          [0, 0, 1, -1, 1],
          [0, 1, 1, 1, 1],
          [0, 1, 0, 1, -1],
        ],
      },
      {
        n: [0, 0, 1],
        u: [1, 0, 0],
        v: [0, 1, 0],
        normAxis: 2,
        axisA: 0,
        axisB: 1,
        swapUvSpan: false,
        corners: [
          [0, 0, 1, -1, -1],
          [1, 0, 1, 1, -1],
          [1, 1, 1, 1, 1],
          [0, 1, 1, -1, 1],
        ],
      },
      {
        n: [0, 0, -1],
        u: [1, 0, 0],
        v: [0, 1, 0],
        normAxis: 2,
        axisA: 0,
        axisB: 1,
        swapUvSpan: false,
        corners: [
          [1, 0, 0, 1, -1],
          [0, 0, 0, -1, -1],
          [0, 1, 0, -1, 1],
          [1, 1, 0, 1, 1],
        ],
      },
    ];

    const cornerUvs: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];

    const dims: [number, number, number] = [this.sx, this.sy, this.sz];
    const coord: [number, number, number] = [0, 0, 0];

    const emitQuad = (
      face: (typeof faces)[number],
      baseX: number,
      baseY: number,
      baseZ: number,
      wA: number,
      wB: number,
      hex: number,
      emVal: number,
      faceAos: [number, number, number, number],
    ): void => {
      tmpCol.setHex(hex);
      const baseVert = positions.length / 3;
      const baseCoord: [number, number, number] = [baseX, baseY, baseZ];
      const uvScaleU = face.swapUvSpan ? wB : wA;
      const uvScaleV = face.swapUvSpan ? wA : wB;

      for (let c = 0; c < 4; c++) {
        const corner = face.corners[c]!;
        const p: [number, number, number] = [baseCoord[0], baseCoord[1], baseCoord[2]];
        p[face.normAxis] += corner[face.normAxis]!;
        p[face.axisA] += corner[face.axisA]! * wA;
        p[face.axisB] += corner[face.axisB]! * wB;

        positions.push(
          (p[0] + ox) * voxelSize,
          p[1] * voxelSize + offsetY,
          (p[2] + oz) * voxelSize,
        );
        normals.push(face.n[0], face.n[1], face.n[2]);
        colors.push(tmpCol.r, tmpCol.g, tmpCol.b);
        uvs.push(cornerUvs[c]![0] * uvScaleU, cornerUvs[c]![1] * uvScaleV);
        emissives.push(emVal);
        aos.push(faceAos[c]!);
      }

      if (faceAos[0] + faceAos[2] > faceAos[1] + faceAos[3]) {
        indices.push(baseVert, baseVert + 1, baseVert + 2, baseVert, baseVert + 2, baseVert + 3);
      } else {
        indices.push(baseVert + 1, baseVert + 2, baseVert + 3, baseVert + 1, baseVert + 3, baseVert);
      }
    };

    for (let f = 0; f < 6; f++) {
      const face = faces[f]!;
      const sD = dims[face.normAxis]!;
      const sA = dims[face.axisA]!;
      const sB = dims[face.axisB]!;
      const maskHex = new Int32Array(sA * sB);
      const maskEm = new Uint8Array(sA * sB);
      const maskAo = new Uint8Array(sA * sB);

      for (let d = 0; d < sD; d++) {
        // Skip hidden underside faces resting flush against the stone floor (y === 0) on grounded models
        if (f === 1 && d === 0 && centerX && centerZ && offsetY === 0) continue;
        maskHex.fill(-1);

        for (let b = 0; b < sB; b++) {
          for (let a = 0; a < sA; a++) {
            coord[face.normAxis] = d;
            coord[face.axisA] = a;
            coord[face.axisB] = b;
            const x = coord[0];
            const y = coord[1];
            const z = coord[2];
            const cellIdx = this.idx(x, y, z);
            const hex = this.data[cellIdx]!;
            if (hex < 0) continue;

            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            if (this.isSolid(nx, ny, nz)) continue;

            const emByte = this.emissiveData[cellIdx]!;
            const emVal = emByte / 255;
            const faceAos: [number, number, number, number] = [1, 1, 1, 1];
            for (let c = 0; c < 4; c++) {
              const [, dy, , su, sv] = face.corners[c]!;
              const s1 = this.isSolid(nx + face.u[0] * su, ny + face.u[1] * su, nz + face.u[2] * su);
              const s2 = this.isSolid(nx + face.v[0] * sv, ny + face.v[1] * sv, nz + face.v[2] * sv);
              const cr = this.isSolid(
                nx + face.u[0] * su + face.v[0] * sv,
                ny + face.u[1] * su + face.v[1] * sv,
                nz + face.u[2] * su + face.v[2] * sv,
              );
              const ao = s1 && s2 ? 0.14 : (3 - (s1 + s2 + cr)) / 3;
              const groundOcc = y === 0 && dy === 0 ? 0.8 : 1.0;
              faceAos[c] = emVal > 0.25 ? Math.max(0.85, ao) : ao * groundOcc;
            }

            const uniformAo =
              Math.abs(faceAos[0] - faceAos[1]) < 0.002 &&
              Math.abs(faceAos[0] - faceAos[2]) < 0.002 &&
              Math.abs(faceAos[0] - faceAos[3]) < 0.002;
            if (!uniformAo) {
              // Concave AO gradient quad: emit exact 1x1 quad with diagonal flip!
              emitQuad(face, x, y, z, 1, 1, hex, emVal, faceAos);
            } else {
              const mIdx = a + b * sA;
              maskHex[mIdx] = hex;
              maskEm[mIdx] = emByte;
              maskAo[mIdx] = Math.round(faceAos[0] * 255);
            }
          }
        }

        // Greedy 2D rectangle merge across all uniform-AO faces on this slice
        for (let b = 0; b < sB; b++) {
          for (let a = 0; a < sA; a++) {
            const m0 = a + b * sA;
            const hex = maskHex[m0]!;
            if (hex < 0) continue;
            const emByte = maskEm[m0]!;
            const aoByte = maskAo[m0]!;

            let wA = 1;
            while (
              a + wA < sA &&
              maskHex[a + wA + b * sA] === hex &&
              maskEm[a + wA + b * sA] === emByte &&
              maskAo[a + wA + b * sA] === aoByte
            ) {
              wA++;
            }

            let wB = 1;
            outerB: while (b + wB < sB) {
              const rowOff = (b + wB) * sA;
              for (let k = 0; k < wA; k++) {
                const mk = a + k + rowOff;
                if (maskHex[mk] !== hex || maskEm[mk] !== emByte || maskAo[mk] !== aoByte) {
                  break outerB;
                }
              }
              wB++;
            }

            for (let db = 0; db < wB; db++) {
              const rowOff = (b + db) * sA;
              for (let da = 0; da < wA; da++) {
                maskHex[a + da + rowOff] = -1;
              }
            }

            coord[face.normAxis] = d;
            coord[face.axisA] = a;
            coord[face.axisB] = b;
            const aoVal = aoByte / 255;
            emitQuad(face, coord[0], coord[1], coord[2], wA, wB, hex, emByte / 255, [aoVal, aoVal, aoVal, aoVal]);
          }
        }
      }
    }

    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    geo.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
    geo.setAttribute('aAo', new BufferAttribute(new Float32Array(aos), 1));
    geo.setAttribute('aEmissive', new BufferAttribute(new Float32Array(emissives), 1));
    geo.setIndex(indices);
    return geo;
  }
}

/**
 * Unified stylized micro-voxel material inheriting full Three.js PCFSoftShadowMap,
 * injected with colored deep-indigo AO, crisp toy-diorama silhouette shading,
 * selective per-voxel crystal/magma self-illumination (`aEmissive`),
 * optional zero-sort 4x4 Bayer occlusion dithering for tall props, and hit flash!
 */
export function createStylizedVoxelMaterial(opts?: {
  emissiveHex?: number;
  emissiveIntensity?: number;
  withFlashUniform?: boolean;
  occlusionTarget?: Vector3;
}): MeshLambertMaterial {
  const mat = new MeshLambertMaterial({
    vertexColors: true,
    emissive: opts?.emissiveHex ?? 0x000000,
    emissiveIntensity: opts?.emissiveIntensity ?? 0,
  });

  const flashUniform = { value: 0 };
  const hasOcc = Boolean(opts?.occlusionTarget);
  mat.userData.uFlash = flashUniform;
  mat.customProgramCacheKey = () => (hasOcc ? 'aurora-stylized-voxel-v3-occ' : 'aurora-stylized-voxel-v3');

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = flashUniform;
    if (opts?.occlusionTarget) {
      shader.uniforms.uOccPos = { value: opts.occlusionTarget };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        attribute float aAo;
        attribute float aEmissive;
        varying float vVoxelAo;
        varying float vVoxelEmissive;
        varying vec2 vVoxelUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying vec3 vPureVertCol;
        `,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vVoxelAo = aAo;
        vVoxelEmissive = aEmissive;
        vVoxelUv = uv;
        vPureVertCol = color.rgb;
        #ifdef USE_INSTANCING_COLOR
          vPureVertCol *= instanceColor.rgb;
        #endif
        vec4 wPos = modelMatrix * vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
          vWorldNorm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);
        #else
          vWorldNorm = normalize(mat3(modelMatrix) * objectNormal);
        #endif
        vWorldPos = wPos.xyz;
        `,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uFlash;
        ${hasOcc ? 'uniform vec3 uOccPos;' : ''}
        varying float vVoxelAo;
        varying float vVoxelEmissive;
        varying vec2 vVoxelUv;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying vec3 vPureVertCol;

        float voxelGrainHash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float bayer4x4(vec2 p) {
          vec2 m = mod(floor(p), 4.0);
          int idx = int(m.y) * 4 + int(m.x);
          if (idx == 0) return 0.0 / 16.0;
          if (idx == 1) return 8.0 / 16.0;
          if (idx == 2) return 2.0 / 16.0;
          if (idx == 3) return 10.0 / 16.0;
          if (idx == 4) return 12.0 / 16.0;
          if (idx == 5) return 4.0 / 16.0;
          if (idx == 6) return 14.0 / 16.0;
          if (idx == 7) return 6.0 / 16.0;
          if (idx == 8) return 3.0 / 16.0;
          if (idx == 9) return 11.0 / 16.0;
          if (idx == 10) return 1.0 / 16.0;
          if (idx == 11) return 9.0 / 16.0;
          if (idx == 12) return 15.0 / 16.0;
          if (idx == 13) return 7.0 / 16.0;
          if (idx == 14) return 13.0 / 16.0;
          return 5.0 / 16.0;
        }
        `,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        ${
          hasOcc
            ? `
        // Smooth screen-door occlusion cutout when tall crystals/trees/pillars block camera sight to hero!
        if (vWorldPos.y > 0.72) {
          float dz = vWorldPos.z - uOccPos.z;
          float dx = abs(vWorldPos.x - uOccPos.x);
          if (dz > 0.2 && dz < 7.2 && dx < 1.65) {
            float occStrength = (1.0 - smoothstep(0.75, 1.65, dx)) * (1.0 - smoothstep(4.8, 7.2, dz));
            if (occStrength > 0.08 && bayer4x4(gl_FragCoord.xy) < occStrength * 0.76) {
              discard;
            }
          }
        }
        `
            : ''
        }
        #include <color_fragment>
        // Colored deep-indigo AO (warm ivory ceramics stay luminous, corners turn rich twilight indigo!)
        vec3 aoTint = mix(vec3(0.32, 0.36, 0.54), vec3(1.0), smoothstep(0.0, 1.0, vVoxelAo));
        diffuseColor.rgb *= aoTint;

        // Subtle tactile matte porcelain / travertine surface grain (zero external texture!)
        float grain = (voxelGrainHash(floor(vWorldPos * 20.0)) - 0.5) * 0.05;
        diffuseColor.rgb *= (1.0 + grain);

        // Micro-bevel catchlight along each unit voxel face rim + top-to-bottom toy vinyl gradient
        vec2 unitUv = fract(vVoxelUv);
        float edgeD = min(min(unitUv.x, 1.0 - unitUv.x), min(unitUv.y, 1.0 - unitUv.y));
        float bevel = smoothstep(0.0, 0.13, edgeD);
        float rimBoost = (1.0 - bevel) * (vWorldNorm.y > 0.5 ? 0.12 : -0.07);
        diffuseColor.rgb *= (1.0 + rimBoost);
        `,
      )
      .replace(
        '#include <dithering_fragment>',
        /* glsl */ `
        vec3 viewDirW = normalize(cameraPosition - vWorldPos);
        vec3 nW = normalize(vWorldNorm);
        float ndv = max(0.0, dot(nW, viewDirW));

        // Crisp stylized toy-cartoon dark silhouette rim on grazing angles + subtle sky back-rim
        float darkContour = mix(0.70, 1.0, smoothstep(0.06, 0.34, ndv));
        gl_FragColor.rgb *= mix(darkContour, 1.0, vVoxelEmissive);
        float fres = pow(1.0 - ndv, 3.0);
        gl_FragColor.rgb += vec3(0.20, 0.72, 0.74) * fres * (0.14 + 0.10 * max(0.0, nW.y));

        // True per-voxel selective self-illumination (glowing visors, plasma coils, chest gold seams & magma cores!)
        if (vVoxelEmissive > 0.02) {
          vec3 glowTarget = vPureVertCol * (1.28 + 0.38 * vVoxelEmissive) + vec3(0.06, 0.07, 0.08) * vVoxelEmissive;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, max(gl_FragColor.rgb, glowTarget), clamp(vVoxelEmissive * 1.15, 0.0, 1.0));
        }

        // Crisp white hit-flash without swapping materials
        if (uFlash > 0.01) {
          gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(1.0, 0.98, 0.92), clamp(uFlash, 0.0, 1.0));
        }
        #include <dithering_fragment>
        `,
      );
  };

  return mat;
}
